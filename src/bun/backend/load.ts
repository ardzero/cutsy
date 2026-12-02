import { cpus, freemem } from "node:os";
import { statfsSync } from "node:fs";
export type LoadState = { cpu: number; ramFree: number; diskFree: number };
const times = () =>
	cpus().reduce(
		(out, cpu) => ({
			busy: out.busy + cpu.times.user + cpu.times.sys + cpu.times.nice + cpu.times.irq,
			total: out.total + Object.values(cpu.times).reduce((a, b) => a + b, 0),
		}),
		{ busy: 0, total: 0 },
	);
export class LoadMonitor {
	private last = times();
	private sampledAt = 0;
	private diskAt = 0;
	readonly state: LoadState = { cpu: 0, ramFree: 99, diskFree: 99 };
	constructor(readonly root: string) {}
	sample(now = Date.now()) {
		if (now - this.sampledAt < 1000) return this.state;
		this.sampledAt = now;
		const next = times(),
			total = next.total - this.last.total;
		if (total > 0)
			this.state.cpu =
				0.55 * this.state.cpu + (0.45 * 100 * (next.busy - this.last.busy)) / total;
		this.last = next;
		this.state.ramFree = freemem() / 1e9;
		if (process.platform === "darwin") {
			const result = Bun.spawnSync(["/usr/bin/vm_stat"], {
				stdout: "pipe",
				stderr: "ignore",
				timeout: 1000,
			});
			if (result.exitCode === 0) {
				const text = new TextDecoder().decode(result.stdout);
				const size = Number(text.match(/page size of (\d+) bytes/)?.[1] ?? 16384);
				const free = Number(text.match(/Pages free:\s+(\d+)/)?.[1]);
				const inactive = Number(text.match(/Pages inactive:\s+(\d+)/)?.[1]);
				if (Number.isFinite(free + inactive))
					this.state.ramFree = ((free + inactive) * size) / 1e9;
			}
		}
		if (now - this.diskAt > 15000) {
			try {
				const info = statfsSync(this.root);
				this.state.diskFree = (info.bavail * info.bsize) / 1e9;
			} catch {
				// A disconnected drive must not crash the worker's admission loop.
			}
			this.diskAt = now;
		}
		return this.state;
	}
	busy() {
		this.sample();
		return this.state.cpu >= 82 || this.state.ramFree < 1.5;
	}
	diskFull() {
		this.sample();
		return this.state.diskFree < 3;
	}
}
export const canAdmit = (
	running: number,
	lastStart: number,
	busy: boolean,
	now = Date.now(),
	workers = 2,
) => running === 0 || (running < workers && now - lastStart > 6000 && !busy);
