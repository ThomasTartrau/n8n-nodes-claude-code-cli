import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fake docker CLI process: the test decides how it ends.
 */
class FakeProcess extends EventEmitter {
	stdout = new EventEmitter();
	stderr = new EventEmitter();
	kill = vi.fn(() => true);
}

let fakeProcess: FakeProcess;

vi.mock("node:child_process", () => ({
	spawn: vi.fn(() => fakeProcess),
}));

const { DockerExecutor } = await import(
	"../../nodes/ClaudeCode/transport/DockerExecutor.js"
);

const credentials = {
	containerIdentifier: "name",
	containerName: "claude",
	claudePath: "claude",
};

describe("DockerExecutor exit handling", () => {
	beforeEach(() => {
		fakeProcess = new FakeProcess();
	});

	it("should report a docker client killed by a signal as a failure", async () => {
		const executor = new DockerExecutor(credentials);
		const pending = executor.execute({
			prompt: "test",
			outputFormat: "text",
			timeout: 30,
		});

		fakeProcess.stdout.emit("data", Buffer.from("partial"));
		fakeProcess.emit("close", null, "SIGKILL");

		const result = await pending;
		expect(result.success).toBe(false);
		expect(result.exitCode).not.toBe(0);
	});

	it("should report a timeout with the configured duration and keep the output", async () => {
		vi.useFakeTimers();
		try {
			const executor = new DockerExecutor(credentials);
			const pending = executor.execute({
				prompt: "test",
				outputFormat: "text",
				timeout: 2,
			});

			fakeProcess.stdout.emit("data", Buffer.from("partial output"));
			vi.advanceTimersByTime(2000);
			expect(fakeProcess.kill).toHaveBeenCalled();
			fakeProcess.emit("close", null, "SIGTERM");

			const result = await pending;
			expect(result.success).toBe(false);
			expect(result.exitCode).toBe(124);
			expect(result.error).toContain("2 seconds");
			expect(result.output).toContain("partial output");
		} finally {
			vi.useRealTimers();
		}
	});
});
