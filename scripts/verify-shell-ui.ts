import { overflowProbe } from "./ui-overflow";
import { popupProbe } from "./ui-popups";
import { contrastProbe } from "./ui-contrast";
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
	const result = await promise;
	if (result && typeof result === "object" && "error" in result)
		throw new Error(String(result.error));
	return result;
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
		"return {viewport:[innerWidth,innerHeight],title:document.querySelector('h1')?.textContent};",
		1320,
		880,
	);
	await capture("cutsy-home-reference-port");
	await evaluate(click("All videos"));
	await capture("cutsy-videos-reference-port");
	for (const theme of ["dark", "light"]) {
		await evaluate(
			`document.documentElement.dataset.theme=${JSON.stringify(theme)};return true;`,
		);
		const contrast = (await evaluate(contrastProbe)) as {
			label: string;
			ratio: number;
			disabled: boolean;
		}[];
		reports[theme + "Contrast"] = contrast;
		if (contrast.some((item) => !item.disabled && item.ratio < 4.5))
			throw new Error("Button contrast fails in " + theme);
		await evaluate(
			"document.activeElement?.blur();document.querySelector('main').scrollTop=0;return true;",
		);
		await capture("cutsy-videos-" + theme);
	}
	await evaluate("document.documentElement.dataset.theme='dark';return true;");

	for (const [name, width, height] of [
		["1320x880", 1320, 880],
		["1000x680", 1000, 680],
	] as const) {
		await evaluate(
			"document.documentElement.dataset.theme='light';const trigger=document.querySelector('.composer [data-slot=collapsible-trigger]');if(trigger.getAttribute('aria-expanded')!=='true')trigger.click();document.querySelector('main').scrollTop=0;await new Promise(r=>setTimeout(r,250));return true;",
			width,
			height,
		);
		await capture(`cutsy-composer-options-light-top-${name}`);
		await evaluate(
			"[...document.querySelectorAll('.composer [data-slot=field-label]')].find(label=>label.textContent==='Caption language').scrollIntoView({block:'center'});return true;",
		);
		await capture(`cutsy-composer-options-light-bottom-${name}`);
	}
	await evaluate(
		"document.querySelector('.composer [data-slot=collapsible-trigger]').click();document.querySelector('main').scrollTop=0;document.documentElement.dataset.theme='dark';return true;",
		1320,
		880,
	);

	reports.collapse = await evaluate(
		"document.querySelector('.sidebar-control').click();await new Promise(r=>setTimeout(r,300));return {collapsed:document.querySelector('.app').classList.contains('collapsed'),focus:document.activeElement?.getAttribute('aria-label')};",
	);
	await capture("cutsy-sidebar-reference-port");
	await evaluate(
		"window.dispatchEvent(new KeyboardEvent('keydown',{key:'b',metaKey:true}));return true;",
	);
	await evaluate(
		"window.dispatchEvent(new KeyboardEvent('keydown',{key:'i',metaKey:true}));await new Promise(r=>setTimeout(r,300));return true;",
	);
	await evaluate(
		"document.querySelector('.import-options [data-slot=collapsible-trigger]').click();await new Promise(r=>setTimeout(r,300));return true;",
	);
	const injected = (await evaluate(`
 const fixture=document.createElement('button');
 fixture.textContent='Overflow regression fixture';
 fixture.style.cssText='width:10px;max-width:10px;height:30px;padding:0;white-space:nowrap;overflow:hidden';
 document.querySelector('.dialog-body').append(fixture);
 const result=await(async()=>{${overflowProbe}})();
 fixture.remove();
 return result;
 `)) as { name: string }[];
	if (!injected.some((item) => item.name === "Overflow regression fixture"))
		throw new Error("Overflow detector missed a deliberately overflowing control");
	reports.overflowDetectorRejectsFixture = true;

	const measure = `const content=document.querySelector('[data-slot="dialog-content"]');const nodes=[content,content.querySelector('.dialog-header'),content.querySelector('.dialog-footer')];return {viewport:[innerWidth,innerHeight],bounds:nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}})};`;
	for (const [name, width, height] of [
		["minimum", 1000, 680],
		["default", 1320, 880],
		["large", 1600, 1000],
	] as const) {
		const result = (await evaluate(measure, width, height)) as {
			viewport: number[];
			bounds: { x: number; y: number; right: number; bottom: number }[];
		};
		reports[name] = result;
		if (
			result.bounds.some(
				(r) =>
					r.x < 0 ||
					r.y < 0 ||
					r.right > result.viewport[0]! ||
					r.bottom > result.viewport[1]!,
			)
		)
			throw new Error("Dialog out of bounds at " + name);
		if (
			Math.abs(
				(result.bounds[0]!.x + result.bounds[0]!.right) / 2 - result.viewport[0]! / 2,
			) > 2
		)
			throw new Error("Dialog is not horizontally centered at " + name);

		reports[`${name}Popups`] = await evaluate(popupProbe);
		if (name === "default")
			await evaluate(
				"const input=[...document.querySelectorAll('.dialog-body input')].find(n=>n.placeholder?.startsWith('https://'));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'https://youtu.be/fixture');input.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,100));return true;",
			);

		if (name === "default") {
			for (const theme of ["dark", "light"]) {
				await evaluate(
					`document.documentElement.dataset.theme=${JSON.stringify(theme)};return true;`,
				);
				const contrast = (await evaluate(contrastProbe)) as {
					disabled: boolean;
					ratio: number;
					label: string;
				}[];
				reports[`${theme}OptionsContrast`] = contrast;
				if (contrast.some((item) => !item.disabled && item.ratio < 4.5))
					throw new Error("Options contrast fails in " + theme);
			}
			await evaluate("document.documentElement.dataset.theme='dark';return true;");
		}

		if (name === "default")
			await evaluate(
				"const input=[...document.querySelectorAll('.dialog-body input')].find(n=>n.placeholder?.startsWith('https://'));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,100));return true;",
			);

		const overflow = (await evaluate(overflowProbe)) as unknown[];
		reports[`${name}TextOverflow`] = overflow;
		if (overflow.length)
			throw new Error(
				"Text overflows its control at " + name + ": " + JSON.stringify(overflow),
			);

		reports[`${name}AfterScroll`] = await evaluate(
			`const content=document.querySelector('[data-slot="dialog-content"]');const panel=content.getBoundingClientRect();const header=content.querySelector('.dialog-header').getBoundingClientRect();const footer=content.querySelector('.dialog-footer').getBoundingClientRect();if(content.scrollTop!==0||header.top<panel.top||footer.bottom>panel.bottom)throw new Error('Dialog chrome scrolled with its body');return {scrollTop:content.scrollTop,headerTop:header.top,footerBottom:footer.bottom};`,
		);

		for (const theme of ["dark", "light"]) {
			await evaluate(
				`document.documentElement.dataset.theme=${JSON.stringify(theme)};return true;`,
			);
			await capture(`cutsy-import-after-${name}-${theme}-bottom`);
			await evaluate(
				"document.querySelector('.dialog-body').scrollTop=0;document.activeElement.blur();return true;",
			);
			await capture(`cutsy-import-after-${name}-${theme}-top`);
			await evaluate(
				"document.querySelector('.dialog-body').scrollTop=document.querySelector('.dialog-body').scrollHeight;return true;",
			);
		}
		await evaluate("document.documentElement.dataset.theme='dark';return true;");

		await capture("cutsy-import-" + name);
	}
} finally {
	await Bun.write(
		"/private/tmp/cutsy-ui-review/shell-report.json",
		JSON.stringify(reports, null, 2),
	);
	server.stop();
}
