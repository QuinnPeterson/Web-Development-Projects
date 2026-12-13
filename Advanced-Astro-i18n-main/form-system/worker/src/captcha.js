/**
 * Form Shield: server side.
 *
 * issueChallenge() returns a signed token plus a random challenge string.
 * verifyCaptcha() checks the signature, expiry, and that the client's nonce
 * solves the proof-of-work. Optionally, a KV binding (CAPTCHA_KV) stops a
 * solved token from being reused.
 *
 * Required secret: CAPTCHA_SECRET (set with `wrangler secret put CAPTCHA_SECRET`).
 */

const DIFFICULTY = 4; // leading hex zeros required (about 65k hashes on average, under a second)
const TOKEN_TTL_MS = 5 * 60 * 1000; // a solve must be submitted within 5 minutes

const encoder = new TextEncoder();

export async function issueChallenge(env) {
	const random = crypto.getRandomValues(new Uint8Array(16));
	const challenge = toHex(random);
	const expiresAt = Date.now() + TOKEN_TTL_MS;

	const payload = toBase64Url(encoder.encode(JSON.stringify({ c: challenge, d: DIFFICULTY, e: expiresAt })));
	const signature = await sign(env.CAPTCHA_SECRET, payload);

	return {
		token: `${payload}.${signature}`,
		challenge,
		difficulty: DIFFICULTY,
		expiresAt,
	};
}

/**
 * @returns {Promise<{ ok: true } | { ok: false, error: string }>}
 */
export async function verifyCaptcha(env, submission) {
	if (!submission || typeof submission.token !== "string" || typeof submission.nonce !== "string") {
		return { ok: false, error: "Please confirm you're not a robot and try again." };
	}

	const [payload, signature] = submission.token.split(".");
	if (!payload || !signature) return fail();

	const validSignature = await verifySignature(env.CAPTCHA_SECRET, payload, signature);
	if (!validSignature) return fail();

	let data;
	try {
		data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
	} catch {
		return fail();
	}

	if (typeof data.e !== "number" || Date.now() > data.e) {
		return { ok: false, error: "Verification expired. Please confirm again and resubmit." };
	}

	const hash = await sha256Hex(`${data.c}:${submission.nonce}`);
	if (!hash.startsWith("0".repeat(data.d))) return fail();

	if (env.CAPTCHA_KV) {
		const key = `captcha:${data.c}`;
		if (await env.CAPTCHA_KV.get(key)) {
			return { ok: false, error: "Verification already used. Please confirm again." };
		}
		await env.CAPTCHA_KV.put(key, "1", { expirationTtl: Math.ceil(TOKEN_TTL_MS / 1000) + 60 });
	}

	return { ok: true };
}

function fail() {
	return { ok: false, error: "Verification failed. Please confirm again and resubmit." };
}

async function importKey(secret) {
	return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
		"sign",
		"verify",
	]);
}

async function sign(secret, data) {
	const key = await importKey(secret);
	const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
	return toBase64Url(new Uint8Array(sig));
}

async function verifySignature(secret, data, signature) {
	const key = await importKey(secret);
	// crypto.subtle.verify compares in constant time.
	return crypto.subtle.verify("HMAC", key, fromBase64Url(signature), encoder.encode(data));
}

async function sha256Hex(text) {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
	return toHex(new Uint8Array(digest));
}

function toHex(bytes) {
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64Url(bytes) {
	let binary = "";
	for (const b of bytes) binary += String.fromCharCode(b);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
	const base64 = str.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(str.length / 4) * 4, "=");
	const binary = atob(base64);
	return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
