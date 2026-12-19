// Adapted from the frozen reference; attribution and MIT terms in NOTICE.
import data from "../../../../assets/reference-roman.json";
import type { Word } from "../../../shared/model";
const hindi = /[\u0900-\u097f]/;
const urdu = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
const more = /[\u0370-\u03ff\u0400-\u04ff\uac00-\ud7a3]/;
const maps = data as unknown as Record<string, Record<string, string> | string[]>;
const map = (key: string) => maps[key] as Record<string, string>;
const list = (key: string) => maps[key] as string[];
export const hasHindi = (text: string) => hindi.test(text);
export const needsRoman = (text: string) =>
	hindi.test(text) || urdu.test(text) || more.test(text);
export const drawable = (text: string) =>
	![...text].some(
		(ch) =>
			/\p{L}/u.test(ch) &&
			!(
				ch.codePointAt(0)! < 0x250 ||
				(ch.codePointAt(0)! >= 0x1e00 && ch.codePointAt(0)! <= 0x1eff)
			),
	);
interface Unit {
	letter: string;
	vowel: string | null;
	consonant: boolean;
	inherent: boolean;
	nasal?: boolean;
}
function hindiWord(word: string): string {
	if (map("_WORDS")[word]) return map("_WORDS")[word]!;
	const units: Unit[] = [];
	const chars = [...word];
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i]!;
		let next = chars[i + 1] ?? "";
		let consonant = map("_CONS")[ch];
		if (consonant !== undefined) {
			if (next === "़") {
				consonant = map("_NUKTA")[ch] ?? consonant;
				i++;
				next = chars[i + 1] ?? "";
			}
			if (next === "्") {
				units.push({ letter: consonant, vowel: null, consonant: true, inherent: false });
				i++;
				continue;
			}
			if (map("_SIGNS")[next]) {
				units.push({
					letter: consonant,
					vowel: map("_SIGNS")[next]!,
					consonant: true,
					inherent: false,
				});
				i++;
				continue;
			}
			units.push({ letter: consonant, vowel: "a", consonant: true, inherent: true });
		} else if (map("_VOWELS")[ch])
			units.push({
				letter: "",
				vowel: map("_VOWELS")[ch]!,
				consonant: false,
				inherent: false,
			});
		else if (map("_NASAL")[ch]) {
			const last = units.at(-1);
			if (last) {
				last.vowel = (last.vowel ?? "") + "n";
				last.inherent = false;
				last.nasal = true;
			} else units.push({ letter: "n", vowel: null, consonant: true, inherent: false });
		} else if (map("_OTHER")[ch] !== undefined)
			units.push({
				letter: map("_OTHER")[ch]!,
				vowel: null,
				consonant: false,
				inherent: false,
			});
		else if (ch !== "़" && ch !== "्")
			units.push({ letter: ch, vowel: null, consonant: false, inherent: false });
	}
	const letters = units.filter((unit) => unit.consonant || unit.vowel);
	if (letters.length > 1 && letters.at(-1)!.inherent) letters.at(-1)!.vowel = null;
	for (let k = letters.length - 2; k > 0; k--) {
		const unit = letters[k]!,
			before = letters[k - 1]!,
			after = letters[k + 1]!;
		if (unit.inherent && before.vowel && after.consonant && after.vowel && !before.nasal)
			unit.vowel = null;
	}
	const short: Record<string, string> = { aa: "a", ee: "i", oo: "u" };
	for (let k = 0; k < letters.length; k++) {
		const unit = letters[k]!,
			after = letters[k + 1];
		if (unit.vowel && short[unit.vowel] && (!after || after.vowel))
			unit.vowel = short[unit.vowel]!;
	}
	return units.map((unit) => unit.letter + (unit.vowel ?? "")).join("");
}
function urduWord(word: string): string {
	if (map("_UR_WORDS")[word]) return map("_UR_WORDS")[word]!;
	const chars = [...word],
		out: string[] = [];
	let previousConsonant = false;
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i]!,
			first = i === 0,
			last = i === chars.length - 1,
			next = chars[i + 1] ?? "";
		if (map("_UR_MARKS")[ch] !== undefined) {
			out.push(map("_UR_MARKS")[ch]!);
			previousConsonant = false;
			continue;
		}
		if (map("_UR_DIGITS")[ch] !== undefined) {
			out.push(map("_UR_DIGITS")[ch]!);
			previousConsonant = false;
			continue;
		}
		if (ch === "ھ") {
			out.push("h");
			continue;
		}
		if (map("_AR_PUNCT")[ch]) {
			out.push(map("_AR_PUNCT")[ch]!);
			previousConsonant = false;
			continue;
		}
		if ("اآأإٱ".includes(ch)) {
			out.push(ch === "آ" ? "aa" : ch === "إ" ? "i" : "a");
			previousConsonant = false;
			continue;
		}
		if ("وؤ".includes(ch)) {
			if (first || !previousConsonant) {
				out.push("w");
				previousConsonant = true;
			} else {
				out.push("o");
				previousConsonant = false;
			}
			continue;
		}
		if ("یيئى".includes(ch)) {
			if (first) {
				out.push("y");
				previousConsonant = true;
			} else {
				out.push(last ? "i" : previousConsonant && !"اآوؤ".includes(next) ? "ee" : "y");
				previousConsonant = out.at(-1) === "y";
			}
			continue;
		}
		if (ch === "ے") {
			out.push("e");
			previousConsonant = false;
			continue;
		}
		if (ch === "ں") {
			out.push("n");
			continue;
		}
		if ("عء".includes(ch)) continue;
		const consonant = map("_UR_CONS")[ch];
		if (consonant === undefined) {
			out.push(ch);
			previousConsonant = false;
			continue;
		}
		if ("ہه".includes(ch) && last && previousConsonant) {
			out.push("a");
			previousConsonant = false;
			continue;
		}
		if (previousConsonant && (i === 1 || (i === 2 && chars[1] === "ھ"))) out.push("a");
		out.push(consonant);
		previousConsonant = true;
	}
	let result = out.join("");
	if (/^[a-z]{2,}$/.test(result) && !/[aeiou]/.test(result))
		result = result.slice(0, -1) + "a" + result.at(-1);
	return result;
}
function letters(run: string): string {
	return [...run.normalize("NFD")]
		.filter((ch) => !/\p{M}/u.test(ch))
		.map((ch) => {
			const low = ch.toLowerCase(),
				result = map("_CYR")[low] ?? map("_GRK")[low];
			return result === undefined
				? ch
				: ch !== low && result
					? result[0]!.toUpperCase() + result.slice(1)
					: result;
		})
		.join("");
}
function korean(run: string): string {
	return [...run]
		.map((ch) => {
			const n = ch.codePointAt(0)! - 0xac00;
			return n >= 0 && n < 11172
				? list("_K_FIRST")[Math.floor(n / 588)]! +
						list("_K_VOWEL")[Math.floor(n / 28) % 21]! +
						list("_K_LAST")[n % 28]!
				: ch;
		})
		.join("");
}
export function toRoman(text: string): string {
	if (hindi.test(text)) text = text.replace(/[\u0900-\u097f]+/g, hindiWord);
	if (urdu.test(text))
		text = text
			.replaceAll("،", ",")
			.replaceAll("؟", "?")
			.replaceAll("۔", ".")
			.replace(/[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]+/g, urduWord);
	if (more.test(text)) {
		text = [...text]
			.map((ch) => (/[\u0370-\u04ff\u1f00-\u1fff]/.test(ch) ? ch.normalize("NFD") : ch))
			.join("");
		text = text
			.replace(/[\uac00-\ud7a3]+/g, korean)
			// oxlint-disable-next-line eslint/no-misleading-character-class -- matches NFD Greek/Cyrillic with combining marks
			.replace(/[\u0370-\u03ff\u0400-\u04ff\u0300-\u036f]+/g, letters)
			.normalize("NFC");
	}
	return text;
}
export function romanWords(words: Word[]): Word[] {
	return words.map((word) =>
		needsRoman(word.w) ? { ...word, w: toRoman(word.w) } : word,
	);
}
