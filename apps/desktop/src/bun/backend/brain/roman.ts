import type { Word } from "../../../shared/model";

const hindi = /[\u0900-\u097f]/;
const urdu = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
const more = /[\u0370-\u03ff\u0400-\u04ff\uac00-\ud7a3]/;

const pairs = (spec: string): Record<string, string> => {
	const out: Record<string, string> = {};
	for (const entry of spec.split(" ")) {
		const idx = entry.indexOf(":");
		if (idx > 0) out[entry.slice(0, idx)] = entry.slice(idx + 1);
	}
	return out;
};

const VOWELS = pairs("अ:a आ:aa इ:i ई:ee उ:u ऊ:oo ऋ:ri ए:e ऐ:ai ओ:o औ:au ऑ:o ऍ:e");
const SIGNS = pairs("ा:aa ि:i ी:ee ु:u ू:oo ृ:ri े:e ै:ai ो:o ौ:au ॉ:o ॅ:e");
const CONS = pairs(
	"क:k ख:kh ग:g घ:gh ङ:n च:ch छ:chh ज:j झ:jh ञ:n ट:t ठ:th ड:d ढ:dh ण:n त:t थ:th द:d ध:dh न:n प:p फ:ph ब:b भ:bh म:m य:y र:r ल:l व:v श:sh ष:sh स:s ह:h ळ:l क़:q ख़:kh ग़:gh ज़:z फ़:f ड़:r ढ़:rh य़:y",
);
const NUKTA = pairs("क:q ख:kh ग:gh ज:z फ:f ड:r ढ:rh य:y");
const NASAL = pairs("ं:n ँ:n");
const OTHER = pairs("ः:h ।:. ॥:. ॐ:om ०:0 १:1 २:2 ३:3 ४:4 ५:5 ६:6 ७:7 ८:8 ९:9");
const WORDS = pairs(
	"में:mein मैं:main हैं:hain है:hai नहीं:nahi नही:nahi हूँ:hoon हूं:hoon क्या:kya क्यों:kyun क्यूँ:kyun यह:yeh वह:woh और:aur भी:bhi ही:hi की:ki जी:ji तो:to हाँ:haan हां:haan यहाँ:yahan यहां:yahan वहाँ:wahan वहां:wahan कहाँ:kahan कहां:kahan थी:thi रही:rahi कभी:kabhi अभी:abhi सभी:sabhi भाई:bhai मुझे:mujhe तुम:tum हम:hum आप:aap बहुत:bahut अच्छा:accha ठीक:theek लिए:liye",
);
const CYR = pairs(
	"а:a б:b в:v г:g д:d е:e ё:yo ж:zh з:z и:i й:y к:k л:l м:m н:n о:o п:p р:r с:s т:t у:u ф:f х:kh ц:ts ч:ch ш:sh щ:shch ъ: ы:y ь: э:e ю:yu я:ya є:ye і:i ї:yi ґ:g ў:u ђ:dj ј:j љ:lj њ:nj ћ:c џ:dz ә:a ғ:g қ:q ң:n ө:o ұ:u ү:u һ:h",
);
const GRK = pairs(
	"α:a β:v γ:g δ:d ε:e ζ:z η:i θ:th ι:i κ:k λ:l μ:m ν:n ξ:x ο:o π:p ρ:r σ:s ς:s τ:t υ:y φ:f χ:ch ψ:ps ω:o",
);
const K_FIRST = "g,kk,n,d,tt,r,m,b,pp,s,ss,,j,jj,ch,k,t,p,h".split(",");
const K_VOWEL = "a,ae,ya,yae,eo,e,yeo,ye,o,wa,wae,oe,yo,u,wo,we,wi,yu,eu,ui,i".split(",");
const K_LAST = ",k,k,k,n,n,n,t,l,k,m,l,l,l,p,l,m,p,p,t,t,ng,t,t,k,t,p,t".split(",");
const UR_WORDS = pairs(
	"ہے:hai ہیں:hain ہوں:hoon ہو:ho ہی:hi یہ:ye وہ:wo کیا:kya کیوں:kyun نہیں:nahi نہ:na میں:main میرا:mera میری:meri میرے:mere تو:to کہ:ke کی:ki کا:ka کے:ke کو:ko سے:se پر:par اور:aur بھی:bhi تھا:tha تھی:thi تھے:the گیا:gaya گئی:gayi رہا:raha رہی:rahi رہے:rahe بہت:bahut اچھا:achha یار:yaar بھائی:bhai آپ:aap ہم:hum تم:tum مجھے:mujhe تمہیں:tumhein اب:ab کر:kar کرو:karo کرنا:karna دیکھو:dekho چلو:chalo ابھی:abhi کبھی:kabhi جی:ji ہاں:haan نا:na اللہ:Allah ٹھیک:theek پتا:pata پتہ:pata لیکن:lekin پھر:phir سب:sab کچھ:kuch کون:kaun کہاں:kahan یہاں:yahan وہاں:wahan ایک:ek دو:do اپنا:apna اپنی:apni لوگ:log بات:baat کام:kaam دن:din آج:aaj کل:kal بس:bas شکریہ:shukriya واہ:wah گھر:ghar ہوا:hua ہوئی:hui ہوئے:hue اس:us ان:un جو:jo جب:jab تب:tab مگر:magar پاکستان:Pakistan زندگی:zindagi پیسے:paise روپے:rupay",
);
const UR_CONS = pairs(
	"ب:b پ:p ت:t ٹ:t ث:s ج:j چ:ch ح:h خ:kh د:d ڈ:d ذ:z ر:r ڑ:r ز:z ژ:zh س:s ش:sh ص:s ض:z ط:t ظ:z غ:gh ف:f ق:q ک:k ك:k گ:g ل:l م:m ن:n ہ:h ه:h ة:a ھ:h",
);
const UR_MARKS = pairs("َ:a ِ:i ُ:u ّ: ْ: ً:an ٰ:a");
const UR_DIGITS = pairs(
	"۰:0 ۱:1 ۲:2 ۳:3 ۴:4 ۵:5 ۶:6 ۷:7 ۸:8 ۹:9 ٠:0 ١:1 ٢:2 ٣:3 ٤:4 ٥:5 ٦:6 ٧:7 ٨:8 ٩:9",
);
const AR_PUNCT = pairs("،:, ؟:? ؛:; ٪:%");

export const hasHindi = (text: string) => hindi.test(text);
export const needsRoman = (text: string) =>
	hindi.test(text) || urdu.test(text) || more.test(text);
export const drawable = (text: string) =>
	![...text].some((ch) => {
		const code = ch.codePointAt(0)!;
		return /\p{L}/u.test(ch) && !(code < 0x250 || (code >= 0x1e00 && code <= 0x1eff));
	});

interface Unit {
	letter: string;
	vowel: string | null;
	consonant: boolean;
	inherent: boolean;
	nasal?: boolean;
}

const hindiWord = (word: string) => {
	if (WORDS[word]) return WORDS[word]!;
	const units: Unit[] = [];
	const chars = [...word];
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i]!;
		let next = chars[i + 1] ?? "";
		let consonant = CONS[ch];
		if (consonant !== undefined) {
			if (next === "़") {
				consonant = NUKTA[ch] ?? consonant;
				next = chars[++i + 1] ?? "";
			}
			if (next === "्") {
				units.push({ letter: consonant, vowel: null, consonant: true, inherent: false });
				i++;
			} else if (SIGNS[next]) {
				units.push({
					letter: consonant,
					vowel: SIGNS[next]!,
					consonant: true,
					inherent: false,
				});
				i++;
			} else {
				units.push({ letter: consonant, vowel: "a", consonant: true, inherent: true });
			}
		} else if (VOWELS[ch]) {
			units.push({ letter: "", vowel: VOWELS[ch]!, consonant: false, inherent: false });
		} else if (NASAL[ch]) {
			const last = units.at(-1);
			if (last) {
				last.vowel = (last.vowel ?? "") + "n";
				last.inherent = false;
				last.nasal = true;
			} else units.push({ letter: "n", vowel: null, consonant: true, inherent: false });
		} else if (OTHER[ch] !== undefined) {
			units.push({ letter: OTHER[ch]!, vowel: null, consonant: false, inherent: false });
		} else if (ch !== "़" && ch !== "्") {
			units.push({ letter: ch, vowel: null, consonant: false, inherent: false });
		}
	}
	const letters = units.filter((u) => u.consonant || u.vowel);
	if (letters.length > 1 && letters.at(-1)!.inherent) letters.at(-1)!.vowel = null;
	for (let k = letters.length - 2; k > 0; k--) {
		const unit = letters[k]!;
		const before = letters[k - 1]!;
		const after = letters[k + 1]!;
		if (unit.inherent && before.vowel && after.consonant && after.vowel && !before.nasal)
			unit.vowel = null;
	}
	const short: Record<string, string> = { aa: "a", ee: "i", oo: "u" };
	for (let k = 0; k < letters.length; k++) {
		const unit = letters[k]!;
		const after = letters[k + 1];
		if (unit.vowel && short[unit.vowel] && (!after || after.vowel))
			unit.vowel = short[unit.vowel]!;
	}
	return units.map((u) => u.letter + (u.vowel ?? "")).join("");
};

const urduWord = (word: string) => {
	if (UR_WORDS[word]) return UR_WORDS[word]!;
	const chars = [...word];
	const out: string[] = [];
	let prevCons = false;
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i]!;
		const first = i === 0;
		const last = i === chars.length - 1;
		const next = chars[i + 1] ?? "";
		const direct = UR_MARKS[ch] ?? UR_DIGITS[ch] ?? AR_PUNCT[ch];
		if (direct !== undefined) {
			out.push(direct);
			prevCons = false;
			continue;
		}
		if (ch === "ھ" || ch === "ں") {
			out.push(ch === "ھ" ? "h" : "n");
			continue;
		}
		if ("عء".includes(ch)) continue;
		if ("اآأإٱ".includes(ch)) {
			out.push(ch === "آ" ? "aa" : ch === "إ" ? "i" : "a");
			prevCons = false;
			continue;
		}
		if ("وؤ".includes(ch)) {
			out.push(first || !prevCons ? "w" : "o");
			prevCons = first || !prevCons;
			continue;
		}
		if ("یيئى".includes(ch)) {
			const val: string = first
				? "y"
				: last
					? "i"
					: prevCons && !"اآوؤ".includes(next)
						? "ee"
						: "y";
			out.push(val);
			prevCons = val === "y";
			continue;
		}
		if (ch === "ے") {
			out.push("e");
			prevCons = false;
			continue;
		}
		const consonant = UR_CONS[ch];
		if (consonant === undefined) {
			out.push(ch);
			prevCons = false;
			continue;
		}
		if ("ہه".includes(ch) && last && prevCons) {
			out.push("a");
			prevCons = false;
			continue;
		}
		if (prevCons && (i === 1 || (i === 2 && chars[1] === "ھ"))) out.push("a");
		out.push(consonant);
		prevCons = true;
	}
	const result = out.join("");
	return /^[a-z]{2,}$/.test(result) && !/[aeiou]/.test(result)
		? `${result.slice(0, -1)}a${result.at(-1)}`
		: result;
};

const transliterateLetters = (run: string) =>
	[...run.normalize("NFD")]
		.filter((ch) => !/\p{M}/u.test(ch))
		.map((ch) => {
			const low = ch.toLowerCase();
			const result = CYR[low] ?? GRK[low];
			return result === undefined
				? ch
				: ch !== low && result
					? result[0]!.toUpperCase() + result.slice(1)
					: result;
		})
		.join("");

const korean = (run: string) =>
	[...run]
		.map((ch) => {
			const n = ch.codePointAt(0)! - 0xac00;
			return n >= 0 && n < 11172
				? K_FIRST[Math.floor(n / 588)]! +
						K_VOWEL[Math.floor(n / 28) % 21]! +
						K_LAST[n % 28]!
				: ch;
		})
		.join("");

export const toRoman = (text: string) => {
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
			.join("")
			.replace(/[\uac00-\ud7a3]+/g, korean)
			// oxlint-disable-next-line eslint/no-misleading-character-class -- matches NFD Greek/Cyrillic with combining marks
			.replace(/[\u0370-\u03ff\u0400-\u04ff\u0300-\u036f]+/g, transliterateLetters)
			.normalize("NFC");
	}
	return text;
};

export const romanWords = (words: Word[]) =>
	words.map((word) => (needsRoman(word.w) ? { ...word, w: toRoman(word.w) } : word));
