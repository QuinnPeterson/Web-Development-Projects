/**
 * Form Shield: a self-hosted "I'm not a robot" verification widget.
 *
 * How it works (no third-party service involved):
 *  1. The user ticks the checkbox.
 *  2. The browser requests a signed challenge from the Worker (GET {base}/captcha).
 *  3. The browser solves a small proof-of-work puzzle with Web Crypto
 *     (find a nonce so SHA-256("challenge:nonce") starts with N zero hex digits).
 *  4. The token + nonce are sent with the form; the Worker verifies both.
 *
 * Bots that skip the widget or only send form data without solving the puzzle are rejected.
 */

const MIN_SOLVE_MS = 700; // keeps the spinner visible so the check feels deliberate

const ICONS = {
	check: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.2 4.2L19 7" /></svg>`,
	shield: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3l7 3v5c0 4.6-3 8.6-7 10-4-1.4-7-5.4-7-10V6l7-3z" /></svg>`,
};

/**
 * Mounts a verification widget and returns a small controller.
 * @param {{ base: string, label?: string, brandText?: string }} options
 */
export function mountCaptcha({ base, label = "I'm not a robot", brandText = "Form Shield" }) {
	const element = document.createElement("div");
	element.className = "fs-captcha";
	element.innerHTML = `
		<button type="button" class="fs-captcha-box" role="checkbox" aria-checked="false" aria-label="${label}">
			<span class="fs-captcha-spinner" aria-hidden="true"></span>
			<span class="fs-captcha-check" aria-hidden="true">${ICONS.check}</span>
		</button>
		<span class="fs-captcha-label">${label}</span>
		<span class="fs-captcha-brand" aria-hidden="true">${ICONS.shield}<span>${brandText}</span></span>
		<span class="fs-captcha-error" role="alert"></span>
	`;

	const box = element.querySelector(".fs-captcha-box");
	const errorEl = element.querySelector(".fs-captcha-error");

	/** @type {"idle"|"checking"|"verified"|"error"} */
	let state = "idle";
	let payload = null;

	const setState = (next, message = "") => {
		state = next;
		element.dataset.state = next;
		box.setAttribute("aria-checked", String(next === "verified"));
		box.disabled = next === "checking" || next === "verified";
		errorEl.textContent = message;
	};

	box.addEventListener("click", async () => {
		if (state !== "idle" && state !== "error") return;
		setState("checking");
		const started = performance.now();
		try {
			const res = await fetch(`${base}/captcha`, { method: "GET", cache: "no-store" });
			if (!res.ok) throw new Error("Verification unavailable. Please try again.");
			const challenge = await res.json();

			const nonce = await solveProofOfWork(challenge.challenge, challenge.difficulty);

			// Keep the checking state visible for a natural feel.
			const elapsed = performance.now() - started;
			if (elapsed < MIN_SOLVE_MS) await delay(MIN_SOLVE_MS - elapsed);

			payload = { token: challenge.token, nonce };
			setState("verified");
		} catch (err) {
			payload = null;
			setState("error", err.message || "Verification failed. Please try again.");
		}
	});

	return {
		element,
		/** True once the puzzle has been solved. */
		isVerified: () => state === "verified",
		/** The data the Worker needs to verify the solve, or null. */
		getPayload: () => (state === "verified" ? payload : null),
		/** Clears the widget back to its unticked state. */
		reset: () => {
			payload = null;
			setState("idle");
		},
		/** Shows an error without changing verification state. */
		showError: (message) => {
			errorEl.textContent = message;
		},
	};
}

async function solveProofOfWork(challenge, difficulty) {
	const prefix = "0".repeat(difficulty);
	for (let nonce = 0; ; nonce++) {
		const hex = await sha256Hex(`${challenge}:${nonce}`);
		if (hex.startsWith(prefix)) return String(nonce);
		// Yield to the UI every so often so the page stays responsive.
		if (nonce % 400 === 0) await delay(0);
	}
}

async function sha256Hex(text) {
	const bytes = new TextEncoder().encode(text);
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
