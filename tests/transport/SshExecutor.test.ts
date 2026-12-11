import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

/**
 * Fake ssh2 exec stream: the test decides how the remote process ends.
 */
class FakeStream extends EventEmitter {
	stderr = new EventEmitter();
	end = vi.fn();
}

let fakeStream: FakeStream;

class FakeClient extends EventEmitter {
	connect() {
		setImmediate(() => this.emit("ready"));
	}
	exec(
		_cmd: string,
		_opts: unknown,
		cb: (err: Error | undefined, stream: FakeStream) => void,
	) {
		cb(undefined, fakeStream);
		// The remote process is killed by a signal: ssh2 reports no exit code
		setImmediate(() => {
			fakeStream.emit("exit", null, "KILL");
			fakeStream.emit("close");
		});
	}
	end() {}
}

vi.mock("ssh2", () => ({
	Client: FakeClient,
	default: { Client: FakeClient },
}));

const { SshExecutor } = await import(
	"../../nodes/ClaudeCode/transport/SshExecutor.js"
);

describe("SshExecutor exit handling", () => {
	// The short test timeout makes sure the result comes from the exit event,
	// not from the 30s connection timeout.
	it("should report a remote process killed by a signal as a failure", async () => {
		fakeStream = new FakeStream();
		const executor = new SshExecutor({
			host: "example.invalid",
			username: "user",
			authMethod: "password",
			password: "unused",
		});

		const result = await executor.execute({
			prompt: "test",
			outputFormat: "text",
			timeout: 30,
		});

		expect(result.success).toBe(false);
		expect(result.exitCode).not.toBe(0);
		expect(result.error ?? "").not.toContain("timeout");
	}, 5000);
});
