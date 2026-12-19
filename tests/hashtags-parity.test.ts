import { expect, test } from "bun:test";
import fixtures from "./fixtures/hashtags-parity.json";
import {
	tag,
	channelTag,
	numbered,
	keywords,
	make,
	apply,
} from "../src/bun/backend/hashtags";

test("hashtag functions match frozen reference outputs", () => {
	const functions: Record<string, (...args: never[]) => unknown> = {
		tag,
		channel_tag: channelTag,
		numbered,
		keywords,
		make,
		apply,
	};
	for (const [name, cases] of Object.entries(fixtures)) {
		for (const item of cases) {
			const args = structuredClone(item.args) as never[];
			expect(functions[name]!(...args), `${name}: ${JSON.stringify(args)}`).toEqual(
				item.output,
			);
			if (name === "apply") expect(functions[name]!(...args)).toBe(args[0]);
		}
	}
});
