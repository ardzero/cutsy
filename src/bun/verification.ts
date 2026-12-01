import { existsSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import type { BrowserWindow } from "electrobun/main";

// Explicit fixture-only entry for measuring the real packaged WebKit viewport.
export function startVerificationBridge(window: BrowserWindow): () => void {
	const directory = process.env.CUTSY_VERIFY_UI_DIRECTORY;
	const reportUrl = process.env.CUTSY_VERIFY_REPORT_URL;
	if (!directory || !reportUrl) return () => {};
	if (
		!directory.startsWith("/private/tmp/cutsy-ui-review/") ||
		!process.env.CUTSY_DATA?.startsWith("/private/tmp/")
	)
		throw new Error("UI verification requires an isolated temporary workspace");
	const url = new URL(reportUrl);
	if (url.hostname !== "127.0.0.1" || url.protocol !== "http:")
		throw new Error("UI reports must stay on loopback");
	const path = join(directory, "command.json");
	const timer = setInterval(() => {
		if (!existsSync(path)) return;
		const command = JSON.parse(readFileSync(path, "utf8")) as {
			id: string;
			js: string;
			width?: number;
			height?: number;
		};
		renameSync(path, join(directory, "consumed.json"));
		if (command.width && command.height) window.setSize(command.width, command.height);
		const id = JSON.stringify(command.id);
		window.webview.executeJavascript(
			`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));let result;try{result=await(async()=>{${command.js}\n})()}catch(error){result={error:String(error)}}await fetch(${JSON.stringify(reportUrl)},{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:${id},result})})})();`,
		);
	}, 100);
	return () => clearInterval(timer);
}
