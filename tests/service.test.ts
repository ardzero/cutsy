import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/bun/backend/store";
import { Tools } from "../src/bun/backend/tools";
import { AppService } from "../src/bun/backend/service";
import { optionsSchema, type Action } from "../src/shared/model";
import { rangeResponse } from "../src/bun/backend/assets";
function fixture() {
	const root = mkdtempSync(join(tmpdir(), "cutsy-service-"));
	const store = new Store(root);
	const service = new AppService(store, new Tools(store, []), {
		async pickFiles() {
			return ["/fixture/video.mp4"];
		},
		async pickFolder() {
			return null;
		},
		openPath() {},
	});
	return {
		root,
		store,
		service,
		close() {
			store.close();
			rmSync(root, { recursive: true, force: true });
		},
	};
}
test("native file imports enter the durable queue", async () => {
	const f = fixture();
	try {
		const result = await f.service.action({
			type: "importFiles",
			options: optionsSchema.parse({}),
		});
		expect(result.ok).toBe(true);
		expect(f.store.jobs()[0]).toMatchObject({
			kind: "file",
			state: "queued",
			source: "/fixture/video.mp4",
		});
	} finally {
		f.close();
	}
});
test("RPC rejects unknown settings and invalid URL hosts", async () => {
	const f = fixture();
	try {
		expect(
			(
				await f.service.action({
					type: "saveSettings",
					settings: { "internal.secret": "bad" },
				})
			).ok,
		).toBe(false);
		expect(
			(
				await f.service.action({
					type: "importUrl",
					url: "https://localhost/internal",
					options: optionsSchema.parse({}),
				})
			).ok,
		).toBe(false);
		expect(
			(await f.service.action({ type: "saveClip", id: "missing" } as Action)).ok,
		).toBe(false);
	} finally {
		f.close();
	}
});
test("local media serving honors valid ranges and rejects out of bounds", async () => {
	const f = fixture();
	try {
		const path = join(f.root, "fixture.mp4");
		await Bun.write(path, "0123456789");
		const response = rangeResponse(
			path,
			new Request("http://localhost/video", { headers: { Range: "bytes=2-5" } }),
		);
		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Range")).toBe("bytes 2-5/10");
		expect(await response.text()).toBe("2345");
		expect(
			rangeResponse(
				path,
				new Request("http://localhost/video", { headers: { Range: "bytes=100-" } }),
			).status,
		).toBe(416);
	} finally {
		f.close();
	}
});
