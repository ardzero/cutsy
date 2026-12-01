import { Store } from "../src/bun/backend/store";
const root = process.env.CUTSY_VERIFY_ROOT ?? "/private/tmp/cutsy-production-check";
const report = await Bun.file(root + "/core-report.json").json();
const clipId = report.clips[0].id;
const store = new Store(root);
const expectedRevision = (store.clip(clipId)?.revision ?? 0) + 1;
let resolveResult: (v: unknown) => void;
const finished = new Promise((resolve) => {
	resolveResult = resolve;
});
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: Number(process.env.CUTSY_VERIFY_PORT ?? 60043),
	async fetch(req) {
		if (req.method === "OPTIONS")
			return new Response(null, {
				headers: {
					"Access-Control-Allow-Origin": "*",
					"Access-Control-Allow-Headers": "Content-Type",
				},
			});
		resolveResult(await req.json());
		return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
	},
});
const js = `document.querySelector('[aria-label="Close Import video"]')?.click();const nav=[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('All videos'));nav.click();await new Promise(r=>setTimeout(r,300));document.querySelector('.shot').click();await new Promise(r=>setTimeout(r,500));const label=[...document.querySelectorAll('label')].find(l=>l.textContent==='Post title');const input=document.getElementById(label.htmlFor);if(!input)throw new Error('Missing title');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Edited synthetic speech fixture');input.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,100));[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Save and render')).click();return {title:input.value,videoReady:document.querySelector('video')?.readyState};`;
await Bun.write(
	"/private/tmp/cutsy-ui-review/bridge/command.json",
	JSON.stringify({ id: "edit-core", js, width: 1320, height: 880 }),
);
const ui = await Promise.race([
	finished,
	new Promise((_, reject) =>
		setTimeout(() => reject(new Error("No packaged UI response")), 20000).unref(),
	),
]);
server.stop();
let edited;
for (let attempt = 0; attempt < 60; attempt++) {
	const clip = store.clip(clipId);
	if (
		clip?.revision === expectedRevision &&
		clip.renderedRevision === expectedRevision &&
		clip.state === "succeeded"
	) {
		edited = clip;
		break;
	}
	await Bun.sleep(500);
}
const evidence = {
	ui,
	edited: edited
		? {
				id: edited.id,
				title: edited.title,
				revision: edited.revision,
				renderedRevision: edited.renderedRevision,
				file: edited.file,
			}
		: null,
};
await Bun.write(
	"/private/tmp/cutsy-ui-review/core-edit-report.json",
	JSON.stringify(evidence, null, 2),
);
console.log(JSON.stringify(evidence));
store.close();
if (!edited) process.exitCode = 1;
