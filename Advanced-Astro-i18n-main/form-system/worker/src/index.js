/**
 * Form System Worker
 *
 *   GET  {prefix}/captcha          -> issue a verification challenge
 *   POST {prefix}/forms/:formId    -> validate, verify, and email a submission
 *
 * Form fields and subjects live in ./forms.js.
 * Sender, recipients, and brand live in ./email-settings.js.
 * Secrets:  CAPTCHA_SECRET
 * Vars:     ALLOWED_ORIGINS
 * Binding:  SEND_EMAIL (Cloudflare Email Service, see wrangler.toml)
 */

import { FORMS } from "./forms.js";
import { EMAIL_SETTINGS } from "./email-settings.js";
import { issueChallenge, verifyCaptcha } from "./captcha.js";
import { buildEmail } from "./email.js";

const MAX_BODY_BYTES = 32 * 1024;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^[0-9+()\-.\s]{7,30}$/;

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const cors = corsHeaders(request, env);

		if (request.method === "OPTIONS") {
			return new Response(null, { status: 204, headers: cors });
		}

		try {
			if (url.pathname === "/api/captcha" && request.method === "GET") {
				return json(await issueChallenge(env), 200, cors);
			}

			const match = url.pathname.match(/^\/api\/forms\/([a-z0-9_-]+)$/i);
			if (match && request.method === "POST") {
				return await handleSubmit(request, env, match[1], cors);
			}

			return json({ ok: false, error: "Not found." }, 404, cors);
		} catch (err) {
			console.error("Unhandled form error", err);
			return json({ ok: false, error: "Something went wrong. Please try again." }, 500, cors);
		}
	},
};

async function handleSubmit(request, env, formId, cors) {
	const form = FORMS[formId];
	if (!form) return json({ ok: false, error: "This form is no longer available." }, 404, cors);

	if (!isAllowedOrigin(request, env)) {
		return json({ ok: false, error: "Request origin not allowed." }, 403, cors);
	}

	// Cheap checks first: reject before reading or parsing anything large.
	if (!(request.headers.get("content-type") || "").startsWith("application/json")) {
		return json({ ok: false, error: "Invalid request." }, 415, cors);
	}
	const length = Number(request.headers.get("content-length") || 0);
	if (length > MAX_BODY_BYTES) {
		return json({ ok: false, error: "Submission is too large." }, 413, cors);
	}

	// Read as text so a missing or wrong Content-Length can't bypass the size cap.
	const raw = await request.text();
	if (raw.length > MAX_BODY_BYTES) {
		return json({ ok: false, error: "Submission is too large." }, 413, cors);
	}

	let body;
	try {
		body = JSON.parse(raw);
	} catch {
		return json({ ok: false, error: "Invalid request." }, 400, cors);
	}
	if (!body || typeof body !== "object") {
		return json({ ok: false, error: "Invalid request." }, 400, cors);
	}

	// Honeypot filled in: pretend success so bots don't learn they were caught.
	if (body._hp) {
		return json({ ok: true, message: form.successMessage }, 200, cors);
	}

	// Field validation is cheap, so it runs before the signature check.
	const { values, errors } = validateSubmission(form, body);
	if (errors.length) return json({ ok: false, error: errors.join(" ") }, 422, cors);

	// Shape check on the captcha before any crypto runs.
	const c = body._captcha;
	if (
		!c ||
		typeof c.token !== "string" ||
		c.token.length > 400 ||
		typeof c.nonce !== "string" ||
		!/^\d{1,12}$/.test(c.nonce)
	) {
		return json({ ok: false, error: "Please confirm you're not a robot and try again." }, 403, cors);
	}

	const captcha = await verifyCaptcha(env, c);
	if (!captcha.ok) return json({ ok: false, error: captcha.error }, 403, cors);

	const { recipients, from, brand } = EMAIL_SETTINGS;
	const to = recipients?.to;
	const cc = recipients?.cc;
	if (!to?.length) {
		console.error("No recipients set in email-settings.js");
		return json({ ok: false, error: "Form is not configured yet." }, 500, cors);
	}

	const replyTo = values[form.replyToField];
	const { subject, html, text } = buildEmail({
		form,
		values,
		brand,
		meta: { submittedAt: new Date(), country: request.cf?.country },
	});

	try {
		await env.SEND_EMAIL.send({
			to,
			cc: cc?.length ? cc : undefined,
			from,
			reply_to: replyTo && EMAIL_PATTERN.test(replyTo) ? replyTo : undefined,
			subject,
			html,
			text,
		});
	} catch (err) {
		console.error("Email send failed", err);
		return json({ ok: false, error: "We couldn't send your message right now. Please try again shortly." }, 502, cors);
	}

	return json({ ok: true, message: form.successMessage }, 200, cors);
}

/**
 * Checks every field the form declares. Unknown fields are ignored, so only
 * what is defined in forms.js reaches the email.
 */
function validateSubmission(form, body) {
	const values = {};
	const errors = [];

	for (const field of form.fields) {
		const label = field.label || field.name;
		let raw = body[field.name];
		if (Array.isArray(raw)) raw = raw.join(", ");
		let value = clean(raw);

		if (!value) {
			if (field.required) errors.push(`${label} is required.`);
			continue;
		}

		if (field.max && value.length > field.max) {
			errors.push(`${label} must be ${field.max} characters or fewer.`);
			continue;
		}

		switch (field.type) {
			case "email":
				if (!EMAIL_PATTERN.test(value)) errors.push(`${label} must be a valid email address.`);
				break;
			case "tel":
				if (!PHONE_PATTERN.test(value)) errors.push(`${label} must be a valid phone number.`);
				break;
			case "select":
				if (field.options && !field.options.some((o) => o.value === value)) {
					errors.push(`Please choose a valid ${label.toLowerCase()}.`);
				} else if (field.options) {
					value = field.options.find((o) => o.value === value).label;
				}
				break;
		}

		values[field.name] = value;
	}

	return { values, errors };
}

/** Removes control characters, normalizes line endings, and trims. */
function clean(input) {
	if (input === undefined || input === null) return "";
	return String(input)
		.replace(/\r\n?/g, "\n")
		.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
		.trim();
}

function isAllowedOrigin(request, env) {
	const origin = request.headers.get("Origin");
	if (!origin || !env.ALLOWED_ORIGINS) return true; // same-origin or unset: allow
	return env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).includes(origin);
}

function corsHeaders(request, env) {
	const origin = request.headers.get("Origin");
	const allowed = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()) : [];
	const headers = {
		"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type, Accept",
		"Access-Control-Max-Age": "86400",
		Vary: "Origin",
	};
	if (origin && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
	return headers;
}

function json(data, status, extraHeaders = {}) {
	return new Response(JSON.stringify(data), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
			...extraHeaders,
		},
	});
}
