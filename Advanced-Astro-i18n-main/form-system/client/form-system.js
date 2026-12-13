/**
 * Form System: client side.
 *
 * Usage (in any Astro page):
 *   import { initFormSystem } from "../../form-system/client/form-system.js";
 *   initFormSystem({ base: import.meta.env.PUBLIC_FORM_ENDPOINT });
 *
 * Any <form data-form-system="form-id"> on the page is enhanced:
 *   - a hidden honeypot field is added (bots fill it, humans never see it)
 *   - the verification widget is inserted above the submit button
 *   - the form is submitted as JSON to {base}/forms/{form-id}
 *   - success / error messages are shown in a live region under the button
 */

import { mountCaptcha } from "./captcha.js";

const DEFAULT_MESSAGES = {
	sending: "Sending...",
	captchaRequired: "Please confirm you're not a robot.",
	networkError: "We couldn't reach the server. Check your connection and try again.",
	genericError: "Something went wrong. Please try again.",
	success: "Thanks! Your message has been sent.",
};

/**
 * @param {{ base?: string, brandText?: string, messages?: Partial<typeof DEFAULT_MESSAGES> }} [options]
 */
export function initFormSystem(options = {}) {
	const config = {
		base: (options.base || "/api").replace(/\/$/, ""),
		brandText: options.brandText,
		messages: { ...DEFAULT_MESSAGES, ...(options.messages || {}) },
	};

	document.querySelectorAll("form[data-form-system]").forEach((form) => enhanceForm(form, config));
}

function enhanceForm(form, config) {
	if (form.dataset.fsReady === "true") return;
	form.dataset.fsReady = "true";

	const formId = form.dataset.formSystem;
	const endpoint = `${config.base}/forms/${encodeURIComponent(formId)}`;
	const submitButton = form.querySelector('[type="submit"]');
	if (!submitButton) return;

	// Honeypot: hidden from people, usually filled in by bots.
	const honeypot = document.createElement("div");
	honeypot.className = "fs-hp";
	honeypot.setAttribute("aria-hidden", "true");
	honeypot.innerHTML = `<label>Leave this field empty<input type="text" name="fs_website" tabindex="-1" autocomplete="off"></label>`;
	form.prepend(honeypot);

	// Verification widget, placed just above the submit button.
	const captcha = mountCaptcha({ base: config.base, brandText: config.brandText });
	const captchaWrap = document.createElement("div");
	captchaWrap.className = "fs-captcha-wrap";
	captchaWrap.appendChild(captcha.element);
	submitButton.before(captchaWrap);

	// Status line for success / error messages.
	const status = document.createElement("p");
	status.className = "fs-status";
	status.setAttribute("role", "status");
	status.setAttribute("aria-live", "polite");
	submitButton.after(status);

	const setStatus = (type, message) => {
		status.dataset.type = type;
		status.textContent = message;
	};

	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		setStatus("", "");

		if (!form.reportValidity()) return;

		if (!captcha.isVerified()) {
			setStatus("error", config.messages.captchaRequired);
			captcha.showError(config.messages.captchaRequired);
			return;
		}

		const originalLabel = submitButton.textContent;
		submitButton.disabled = true;
		submitButton.textContent = config.messages.sending;
		form.setAttribute("aria-busy", "true");

		try {
			const body = {
				...serializeForm(form),
				_hp: form.querySelector('input[name="fs_website"]')?.value || "",
				_captcha: captcha.getPayload(),
			};

			const res = await fetch(endpoint, {
				method: "POST",
				headers: { "Content-Type": "application/json", Accept: "application/json" },
				body: JSON.stringify(body),
			});

			const data = await res.json().catch(() => ({}));
			if (!res.ok || !data.ok) {
				throw new Error(data.error || config.messages.genericError);
			}

			form.reset();
			setStatus("success", data.message || config.messages.success);
		} catch (err) {
			const isNetwork = err instanceof TypeError;
			setStatus("error", isNetwork ? config.messages.networkError : err.message);
		} finally {
			// Tokens are single-use, so always reset the widget after a submit attempt.
			captcha.reset();
			submitButton.disabled = false;
			submitButton.textContent = originalLabel;
			form.removeAttribute("aria-busy");
		}
	});
}

/**
 * Converts the form's named fields into a plain object.
 * Repeated names (checkbox groups) become arrays. Honeypot fields are skipped.
 */
function serializeForm(form) {
	const data = {};
	for (const [name, value] of new FormData(form).entries()) {
		if (name.startsWith("fs_")) continue;
		if (name in data) {
			data[name] = [].concat(data[name], value);
		} else {
			data[name] = value;
		}
	}
	return data;
}
