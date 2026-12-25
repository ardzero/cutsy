import { mkdirSync, openSync, closeSync, writeSync } from "node:fs";
import { dirname } from "node:path";
export const run = async (
	command: string[],
	options: {
		signal?: AbortSignal;
		input?: Uint8Array;
		cwd?: string;
		timeout?: number;
		log?: string;
		outputLimit?: number;
		onLine?: (line: string) => void;
		onStdoutBytes?: (bytes: Uint8Array) => void;
	} = {},
) => {
	options.signal?.throwIfAborted();
	const isWin = process.platform === "win32";
	const proc = Bun.spawn(command, {
		cwd: options.cwd,
		stdin: options.input ? new Blob([new Uint8Array(options.input)]) : "ignore",
		stdout: "pipe",
		stderr: "pipe",
		detached: !isWin,
		windowsHide: true,
		env: isWin ? process.env : { ...process.env, LC_ALL: "en_US.UTF-8" },
	});
	let fd: number | undefined;
	if (options.log) {
		mkdirSync(dirname(options.log), { recursive: true });
		fd = openSync(options.log, "a");
	}
	let killed = false;
	const kill = () => {
		killed = true;
		if (isWin) {
			proc.kill();
			return;
		}
		try {
			process.kill(-proc.pid, "SIGTERM");
		} catch {
			proc.kill();
		}
		const hard = setTimeout(() => {
			try {
				process.kill(-proc.pid, "SIGKILL");
			} catch {}
		}, 2000);
		hard.unref();
	};
	options.signal?.addEventListener("abort", kill, { once: true });
	const timer = setTimeout(kill, options.timeout ?? 3600000);
	const read = async (stream: ReadableStream<Uint8Array>, binary = false) => {
		let out = "";
		let pending = "";
		const decoder = new TextDecoder();
		for await (const b of stream) {
			if (binary) {
				options.onStdoutBytes!(b);
				continue;
			}
			const text = decoder.decode(b, { stream: true });
			if (fd !== undefined) writeSync(fd, text);
			out = (out + text).slice(-(options.outputLimit ?? 2000000));
			pending += text;
			const lines = pending.split(/[\r\n]/);
			pending = lines.pop() ?? "";
			for (const line of lines) options.onLine?.(line);
		}
		if (pending) options.onLine?.(pending);
		return out;
	};
	try {
		const [stdout, stderr, code] = await Promise.all([
			read(proc.stdout, Boolean(options.onStdoutBytes)),
			read(proc.stderr),
			proc.exited,
		]);
		if (killed) {
			options.signal?.throwIfAborted();
			throw new Error("Process timed out");
		}
		if (code !== 0)
			throw new Error(stderr.slice(-4000) || `${command[0]} exited ${code}`);
		return { stdout, stderr };
	} catch (error) {
		if (proc.exitCode === null) {
			kill();
			await proc.exited;
		}
		throw error;
	} finally {
		clearTimeout(timer);
		options.signal?.removeEventListener("abort", kill);
		if (fd !== undefined) closeSync(fd);
	}
};
