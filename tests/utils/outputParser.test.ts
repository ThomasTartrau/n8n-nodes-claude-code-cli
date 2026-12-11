import { describe, it, expect } from "vitest";
import {
	parseJsonOutput,
	normalizeOutput,
	createErrorResult,
	parseStreamJsonOutput,
	normalizeStreamOutput,
} from "../../nodes/ClaudeCode/utils/outputParser.js";
import {
	validJsonOutputs,
	invalidJsonOutputs,
	parsedOutputs,
	validStreamJsonOutputs,
	prefixedJsonOutputs,
} from "../fixtures/mockOutputs.js";

describe("outputParser", () => {
	describe("parseJsonOutput", () => {
		it.each([
			"error_during_execution",
			"error_max_budget_usd",
		])("should flag a result event with subtype %s as error", (subtype) => {
			const result = parseJsonOutput(
				JSON.stringify({ type: "result", subtype, session_id: "s" }),
			);

			expect(result.is_error).toBe(true);
		});

		it("should flag a result event with is_error true as error", () => {
			const result = parseJsonOutput(
				JSON.stringify({ type: "result", subtype: "success", is_error: true }),
			);

			expect(result.is_error).toBe(true);
		});

		it("should parse valid simple JSON output", () => {
			const result = parseJsonOutput(validJsonOutputs.simple);

			expect(result.session_id).toBe("abc123");
			expect(result.result).toBe("Hello!");
		});

		it("should parse JSON with usage data", () => {
			const result = parseJsonOutput(validJsonOutputs.withUsage);

			expect(result.session_id).toBe("sess-with-usage");
			expect(result.result).toBe("Task completed");
			expect(result.is_error).toBe(false);
			expect(result.total_cost_usd).toBe(0.05);
			expect(result.num_turns).toBe(3);
			expect(result.usage?.input_tokens).toBe(1500);
			expect(result.usage?.output_tokens).toBe(800);
		});

		it("should parse complete JSON with all fields", () => {
			const result = parseJsonOutput(validJsonOutputs.complete);

			expect(result.session_id).toBe("sess-complete");
			expect(result.result).toBe("All done");
			expect(result.is_error).toBe(false);
			expect(result.total_cost_usd).toBe(0.123);
			expect(result.total_duration_ms).toBe(5000);
			expect(result.total_duration_api_ms).toBe(4500);
			expect(result.num_turns).toBe(5);
			expect(result.usage?.input_tokens).toBe(2000);
			expect(result.usage?.output_tokens).toBe(1000);
		});

		it("should parse JSON with is_error flag", () => {
			const result = parseJsonOutput(validJsonOutputs.error);

			expect(result.session_id).toBe("sess-error");
			expect(result.is_error).toBe(true);
			expect(result.result).toBe("Error: Something went wrong");
		});

		it("should handle unicode in result", () => {
			const result = parseJsonOutput(validJsonOutputs.withUnicode);

			expect(result.session_id).toBe("unicode");
			expect(result.result).toBe("Hello 世界");
		});

		it("should return last valid JSON when multiple lines present", () => {
			const result = parseJsonOutput(validJsonOutputs.multiLine);

			expect(result.session_id).toBe("second");
			expect(result.result).toBe("line2");
		});

		it("should return default output for empty string", () => {
			const result = parseJsonOutput(invalidJsonOutputs.empty);

			expect(result.session_id).toBe("");
			expect(result.result).toBeUndefined();
			expect(result.is_error).toBe(false);
		});

		it("should return default output for whitespace-only input", () => {
			const result = parseJsonOutput(invalidJsonOutputs.whitespace);

			expect(result.session_id).toBe("");
			expect(result.result).toBeUndefined();
			expect(result.is_error).toBe(false);
		});

		it("should return default output for non-JSON text", () => {
			const result = parseJsonOutput(invalidJsonOutputs.notJson);

			expect(result.session_id).toBe("");
			expect(result.result).toBeUndefined();
		});

		it("should return default output for malformed JSON", () => {
			const result = parseJsonOutput(invalidJsonOutputs.malformed);

			expect(result.session_id).toBe("");
			expect(result.result).toBeUndefined();
		});

		it("should return default output for partial JSON", () => {
			const result = parseJsonOutput(invalidJsonOutputs.partialJson);

			expect(result.session_id).toBe("");
			expect(result.result).toBeUndefined();
		});

		it("should handle JSON with extra whitespace around it", () => {
			const input = '  \n  {"session_id":"trimmed","result":"ok"}  \n  ';
			const result = parseJsonOutput(input);

			expect(result.session_id).toBe("trimmed");
			expect(result.result).toBe("ok");
		});

		it("should handle JSON with nested objects", () => {
			const input = JSON.stringify({
				session_id: "nested",
				result: "done",
				usage: {
					input_tokens: 100,
					output_tokens: 50,
				},
			});

			const result = parseJsonOutput(input);

			expect(result.session_id).toBe("nested");
			expect(result.usage?.input_tokens).toBe(100);
		});

		it("should parse JSON after warning prefix lines", () => {
			const result = parseJsonOutput(prefixedJsonOutputs.warningPrefix);

			expect(result.session_id).toBe("after-warning");
			expect(result.result).toBe("Task done");
			expect(result.is_error).toBe(false);
		});

		it("should parse JSON after multiple non-JSON prefix lines", () => {
			const result = parseJsonOutput(prefixedJsonOutputs.multipleWarnings);

			expect(result.session_id).toBe("after-multi-warn");
			expect(result.result).toBe("OK");
			expect(result.num_turns).toBe(5);
		});

		it("should convert stream result event to json output format", () => {
			const result = parseJsonOutput(prefixedJsonOutputs.streamEventWithPrefix);

			expect(result.session_id).toBe("prefixed-stream");
			expect(result.result).toBe("Analysis complete");
			expect(result.is_error).toBe(false);
			expect(result.total_cost_usd).toBe(0.03);
			expect(result.num_turns).toBe(7);
			expect(result.usage?.input_tokens).toBe(2000);
			expect(result.usage?.output_tokens).toBe(500);
		});

		it("should convert stream error event correctly", () => {
			const result = parseJsonOutput(prefixedJsonOutputs.streamErrorWithPrefix);

			expect(result.result).toBe("Agent crashed");
			expect(result.is_error).toBe(true);
		});

		it("should return default output when only non-JSON lines present", () => {
			const result = parseJsonOutput(prefixedJsonOutputs.onlyWarnings);

			expect(result.session_id).toBe("");
			expect(result.result).toBeUndefined();
		});
	});

	describe("normalizeOutput", () => {
		it("should mark as success when exitCode is 0 and no error flag", () => {
			const result = normalizeOutput(parsedOutputs.success, 0, 1000);

			expect(result.success).toBe(true);
			expect(result.sessionId).toBe("sess-success");
			expect(result.output).toBe("Task completed successfully");
			expect(result.error).toBeUndefined();
			expect(result.exitCode).toBe(0);
			expect(result.duration).toBe(1000);
		});

		it("should mark as failure when exitCode is non-zero", () => {
			const result = normalizeOutput(
				parsedOutputs.success,
				1,
				500,
				"Command failed",
			);

			expect(result.success).toBe(false);
			expect(result.error).toBe("Command failed");
			expect(result.exitCode).toBe(1);
		});

		it("should mark as failure when is_error is true", () => {
			const result = normalizeOutput(parsedOutputs.errorFlag, 0, 500);

			expect(result.success).toBe(false);
			expect(result.error).toBe("An error occurred");
		});

		it("should use result as error when is_error true and no stderr", () => {
			const result = normalizeOutput(parsedOutputs.errorFlag, 0, 500);

			expect(result.error).toBe("An error occurred");
		});

		it("should prefer stderr over result for error message", () => {
			const result = normalizeOutput(
				parsedOutputs.errorFlag,
				1,
				500,
				"Stderr message",
			);

			expect(result.error).toBe("Stderr message");
		});

		it("should convert usage to camelCase", () => {
			const result = normalizeOutput(parsedOutputs.success, 0, 100);

			expect(result.usage?.inputTokens).toBe(500);
			expect(result.usage?.outputTokens).toBe(200);
		});

		it("should handle output without usage", () => {
			const result = normalizeOutput(parsedOutputs.minimal, 0, 100);

			expect(result.usage).toBeUndefined();
		});

		it("should include cost when present", () => {
			const result = normalizeOutput(parsedOutputs.success, 0, 100);

			expect(result.cost).toBe(0.05);
		});

		it("should include numTurns when present", () => {
			const result = normalizeOutput(parsedOutputs.success, 0, 100);

			expect(result.numTurns).toBe(2);
		});

		it("should handle empty session_id", () => {
			const result = normalizeOutput(parsedOutputs.noSession, 0, 100);

			expect(result.sessionId).toBe("");
		});

		it("should handle undefined result", () => {
			const result = normalizeOutput(parsedOutputs.minimal, 0, 100);

			expect(result.output).toBe("");
		});

		it("should include rawOutput", () => {
			const result = normalizeOutput(parsedOutputs.success, 0, 100);

			expect(result.rawOutput).toBeDefined();
			expect(result.rawOutput?.session_id).toBe("sess-success");
		});

		it("should handle high exit codes", () => {
			const result = normalizeOutput(parsedOutputs.minimal, 255, 100);

			expect(result.success).toBe(false);
			expect(result.exitCode).toBe(255);
		});
	});

	describe("createErrorResult", () => {
		it("should create error result with all fields", () => {
			const result = createErrorResult("Connection timeout", 124, 30000);

			expect(result.success).toBe(false);
			expect(result.error).toBe("Connection timeout");
			expect(result.exitCode).toBe(124);
			expect(result.duration).toBe(30000);
			expect(result.sessionId).toBe("");
			expect(result.output).toBe("");
		});

		it("should handle empty error message", () => {
			const result = createErrorResult("", 1, 0);

			expect(result.success).toBe(false);
			expect(result.error).toBe("");
		});

		it("should handle zero duration", () => {
			const result = createErrorResult("Error", 1, 0);

			expect(result.duration).toBe(0);
		});

		it("should handle high exit code", () => {
			const result = createErrorResult("Killed", 137, 1000);

			expect(result.exitCode).toBe(137);
		});

		it("should not include optional fields", () => {
			const result = createErrorResult("Error", 1, 100);

			expect(result.cost).toBeUndefined();
			expect(result.usage).toBeUndefined();
			expect(result.numTurns).toBeUndefined();
			expect(result.rawOutput).toBeUndefined();
		});
	});

	describe("parseStreamJsonOutput", () => {
		it("should parse simple stream output", () => {
			const { events, result } = parseStreamJsonOutput(
				validStreamJsonOutputs.simple,
			);

			expect(events.length).toBe(3);
			expect(events[0].type).toBe("system");
			expect(result).not.toBeNull();
			expect(result?.subtype).toBe("success");
		});

		it("should capture all tool use events", () => {
			const { events } = parseStreamJsonOutput(
				validStreamJsonOutputs.withToolUse,
			);

			const toolUseEvent = events.find(
				(e) =>
					e.type === "assistant" &&
					(e as { message?: { content?: Array<{ type: string }> } }).message
						?.content?.[0]?.type === "tool_use",
			);
			expect(toolUseEvent).toBeDefined();

			const toolResultEvent = events.find((e) => e.type === "user");
			expect(toolResultEvent).toBeDefined();
		});

		it("should handle empty input", () => {
			const { events, result } = parseStreamJsonOutput("");

			expect(events.length).toBe(0);
			expect(result).toBeNull();
		});

		it("should handle whitespace-only input", () => {
			const { events, result } = parseStreamJsonOutput("   \n  \n   ");

			expect(events.length).toBe(0);
			expect(result).toBeNull();
		});

		it("should skip non-JSON lines", () => {
			const input = [
				'{"type":"system","subtype":"init","session_id":"test"}',
				"some log output",
				'{"type":"result","subtype":"success","result":"done"}',
			].join("\n");

			const { events, result } = parseStreamJsonOutput(input);

			expect(events.length).toBe(2);
			expect(result?.result).toBe("done");
		});

		it("should skip malformed JSON lines starting with {", () => {
			const input = [
				'{"type":"system","subtype":"init","session_id":"test"}',
				'{"broken": ',
				'{"type":"result","subtype":"success","result":"done"}',
			].join("\n");

			const { events, result } = parseStreamJsonOutput(input);

			expect(events.length).toBe(2);
			expect(result?.result).toBe("done");
		});

		it("should handle K8s warning prefixes before stream events", () => {
			const input = [
				"Warning: MCP servers blocked by enterprise policy: discord",
				'{"type":"system","subtype":"init","session_id":"k8s-stream"}',
				'{"type":"result","subtype":"success","result":"OK"}',
			].join("\n");

			const { events, result } = parseStreamJsonOutput(input);

			expect(events.length).toBe(2);
			expect(result?.result).toBe("OK");
		});
	});

	describe("normalizeStreamOutput", () => {
		it("should extract session_id from init event", () => {
			const { events, result } = parseStreamJsonOutput(
				validStreamJsonOutputs.simple,
			);
			const normalized = normalizeStreamOutput(events, result, 0, 1000);

			expect(normalized.sessionId).toBe("stream-1");
		});

		it("should mark as success when result subtype is success", () => {
			const { events, result } = parseStreamJsonOutput(
				validStreamJsonOutputs.simple,
			);
			const normalized = normalizeStreamOutput(events, result, 0, 1000);

			expect(normalized.success).toBe(true);
		});

		it("should mark as failure when result subtype is error", () => {
			const { events, result } = parseStreamJsonOutput(
				validStreamJsonOutputs.errorResult,
			);
			const normalized = normalizeStreamOutput(events, result, 0, 500);

			expect(normalized.success).toBe(false);
		});

		it("should include all stream events in result", () => {
			const { events, result } = parseStreamJsonOutput(
				validStreamJsonOutputs.withToolUse,
			);
			const normalized = normalizeStreamOutput(events, result, 0, 1000);

			expect(normalized.streamEvents).toBeDefined();
			expect(normalized.streamEvents?.length).toBe(4);
		});

		it("should extract cost and usage from result event", () => {
			const { events, result } = parseStreamJsonOutput(
				validStreamJsonOutputs.withToolUse,
			);
			const normalized = normalizeStreamOutput(events, result, 0, 1000);

			expect(normalized.cost).toBe(0.01);
			expect(normalized.usage?.inputTokens).toBe(100);
			expect(normalized.usage?.outputTokens).toBe(50);
		});

		it.each([
			"error",
			"error_max_turns",
			"error_during_execution",
			"error_max_budget_usd",
			"error_max_structured_output_retries",
		])("should mark subtype %s as failure", (subtype) => {
			const { events, result } = parseStreamJsonOutput(
				JSON.stringify({ type: "result", subtype, session_id: "s" }),
			);

			expect(normalizeStreamOutput(events, result, 0, 10).success).toBe(false);
		});

		it("should mark is_error true as failure even with subtype success", () => {
			const { events, result } = parseStreamJsonOutput(
				JSON.stringify({
					type: "result",
					subtype: "success",
					is_error: true,
					result: "API Error",
				}),
			);

			const normalized = normalizeStreamOutput(events, result, 0, 10);
			expect(normalized.success).toBe(false);
			expect(normalized.error).toBe("API Error");
		});

		it("should keep success when is_error is false", () => {
			const { events, result } = parseStreamJsonOutput(
				JSON.stringify({ type: "result", subtype: "success", is_error: false }),
			);

			expect(normalizeStreamOutput(events, result, 0, 10).success).toBe(true);
		});

		it("should handle missing result event", () => {
			const events = [
				{ type: "system" as const, subtype: "init", session_id: "test" },
			];
			const normalized = normalizeStreamOutput(events, null, 0, 1000);

			expect(normalized.success).toBe(true);
			expect(normalized.output).toBe("");
		});
	});
});
