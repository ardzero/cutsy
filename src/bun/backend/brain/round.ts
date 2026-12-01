/** Decimal rounding with ties to even, using the actual IEEE-754 input value. */
export const roundDecimal = (value: number, digits = 2): number => {
	if (!Number.isFinite(value) || value === 0) return value;
	const data = new DataView(new ArrayBuffer(8));
	data.setFloat64(0, Math.abs(value));
	const bits = data.getBigUint64(0);
	const exponentBits = Number((bits >> 52n) & 0x7ffn);
	const fraction = bits & ((1n << 52n) - 1n);
	const mantissa = exponentBits ? fraction + (1n << 52n) : fraction;
	const exponent = (exponentBits || 1) - 1023 - 52;
	const factor = 10n ** BigInt(digits);
	const numerator = mantissa * factor * (exponent > 0 ? 1n << BigInt(exponent) : 1n);
	const denominator = exponent < 0 ? 1n << BigInt(-exponent) : 1n;
	let rounded = numerator / denominator;
	const remainder = numerator % denominator;
	if (remainder * 2n > denominator || (remainder * 2n === denominator && rounded % 2n))
		rounded++;
	return Math.sign(value) * (Number(rounded) / Number(factor));
};
