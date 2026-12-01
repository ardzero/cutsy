import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { run } from "../src/bun/backend/process";
const directory = "/private/tmp/cutsy-ui-review/bridge";
mkdirSync(directory, { recursive: true });
const waiting = new Map<
	string,
	{ resolve: (result: unknown) => void; reject: (error: Error) => void }
>();
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		if (request.method === "OPTIONS")
			return new Response(null, {
				headers: {
					"Access-Control-Allow-Origin": "*",
					"Access-Control-Allow-Headers": "Content-Type",
				},
			});
		const data = (await request.json()) as { id: string; result: unknown };
		waiting.get(data.id)?.resolve(data.result);
		waiting.delete(data.id);
		return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
	},
});
await Bun.write(
	join(directory, "environment.txt"),
	`CUTSY_VERIFY_UI_DIRECTORY=${directory}\nCUTSY_VERIFY_REPORT_URL=http://127.0.0.1:${server.port}/report\n`,
);
console.log(`UI verifier ready; report port ${server.port}`);
async function evaluate(js: string, width?: number, height?: number): Promise<unknown> {
	const id = crypto.randomUUID();
	const promise = new Promise((resolve, reject) => {
		waiting.set(id, { resolve, reject });
		setTimeout(() => {
			if (waiting.delete(id)) reject(new Error("Packaged WebKit did not answer"));
		}, 20000).unref();
	});
	await Bun.write(
		join(directory, "command.json.tmp"),
		JSON.stringify({ id, js, width, height }),
	);
	const { renameSync } = await import("node:fs");
	renameSync(join(directory, "command.json.tmp"), join(directory, "command.json"));
	return promise;
}
async function capture(name: string) {
	const output = await run(["swift", "/private/tmp/cutsy-windows.swift"]);
	const match = output.stdout.match(/^Cutsy\t(\d+)\t\{/m);
	if (!match) throw new Error("Cutsy window is not visible");
	await run([
		"/usr/sbin/screencapture",
		"-x",
		"-l",
		match[1]!,
		`/private/tmp/cutsy-ui-review/${name}.png`,
	]);
}
const ready = await new Promise<boolean>((resolve) => {
	const timer = setInterval(() => {
		if (Bun.file(join(directory, "start")).size) {
			clearInterval(timer);
			resolve(true);
		}
	}, 200);
});
void ready;
const click = (label: string) =>
	`const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(label)}));if(!button)throw new Error('Missing button');button.click();await new Promise(r=>setTimeout(r,250));return true;`;
const reports: Record<string, unknown> = {};
try {
	reports.home = await evaluate(
		"return {title:document.querySelector('h1')?.textContent,viewport:[innerWidth,innerHeight]};",
		1320,
		880,
	);
	await capture("home");
	reports.collapse = await evaluate(
		"document.querySelector('.sidebar-toggle').click();await new Promise(r=>setTimeout(r,250));return {collapsed:document.querySelector('.sidebar').inert,focused:document.activeElement?.getAttribute('aria-label')};",
	);
	await capture("sidebar-collapsed");
	await evaluate(
		"document.dispatchEvent(new KeyboardEvent('keydown',{key:'b',metaKey:true,bubbles:true}));await new Promise(r=>setTimeout(r,250));return document.querySelector('.sidebar').inert;",
	);
	await evaluate(click("Clip library"));
	await capture("library");
	reports.editor = await evaluate(
		"document.querySelector('.clip-card').click();await new Promise(r=>setTimeout(r,600));const video=document.querySelector('video');await video.play();return {ready:video.readyState,width:video.videoWidth};",
	);
	await capture("clip-editor");
	await evaluate(click("Back to library"));
	await evaluate(
		"window.dispatchEvent(new KeyboardEvent('keydown',{key:'i',metaKey:true}));await new Promise(r=>setTimeout(r,250));return true;",
	);
	await capture("import-dialog");
	const measure = `const content=document.querySelector('[data-slot="dialog-content"]');const header=content.querySelector('.dialog-header');const footer=content.querySelector('.dialog-footer');const rect=element=>{const r=element.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};const result={viewport:[innerWidth,innerHeight],content:rect(content),header:rect(header),footer:rect(footer)};return result;`;
	for (const [name, width, height] of [
		["minimum", 1000, 680],
		["default", 1320, 880],
		["large", 1600, 1000],
	] as const) {
		reports[`dialog-${name}`] = await evaluate(measure, width, height);
		await capture(`import-${name}`);
	}
	await evaluate(
		"document.querySelector('.dialog-footer [data-slot=" +
			JSON.stringify("dialog-close") +
			"]').click();await new Promise(r=>setTimeout(r,200));return true;",
		1320,
		880,
	);
	await evaluate(
		"window.dispatchEvent(new KeyboardEvent('keydown',{key:',',metaKey:true}));await new Promise(r=>setTimeout(r,250));return true;",
	);
	await capture("settings");
	await evaluate(
		"window.dispatchEvent(new KeyboardEvent('keydown',{key:'p',metaKey:true}));await new Promise(r=>setTimeout(r,250));return true;",
	);
	await capture("command-palette");
	await evaluate(
		"window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));document.querySelectorAll('[data-slot=" +
			JSON.stringify("dialog-close") +
			"]').forEach(b=>b.click());document.documentElement.dataset.theme='light';return true;",
	);
	await capture("light-theme");
	await evaluate(click("Workspace"), 1000, 680);
	await capture("minimum-window");
	await Bun.write(
		"/private/tmp/cutsy-ui-review/report.json",
		JSON.stringify(reports, null, 2),
	);
	for (const [name, value] of Object.entries(reports))
		if (name.startsWith("dialog-")) {
			const report = value as {
				viewport: [number, number];
				content: { x: number; y: number; right: number; bottom: number };
				header: { y: number };
				footer: { bottom: number };
			};
			if (
				report.content.x < 16 ||
				report.content.y < 56 ||
				report.content.right > report.viewport[0] - 16 ||
				report.content.bottom > report.viewport[1] - 16 ||
				report.header.y < report.content.y ||
				report.footer.bottom > report.content.bottom + 1
			)
				throw new Error(`${name}: dialog escaped viewport`);
		}
	console.log(
		"Packaged dialog bounds, title and footer stayed inside all three viewports.",
	);
} finally {
	server.stop(true);
}
