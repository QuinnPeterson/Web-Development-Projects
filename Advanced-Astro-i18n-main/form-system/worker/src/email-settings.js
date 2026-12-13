/**
 * Email settings: edit this file to change who sends, who receives, and how emails look.
 * Changes take effect after `npm run deploy` in form-system/worker.
 *
 * Note: this file is plain code, so these addresses are visible in your repo.
 * If the repo is public and you'd rather keep the addresses private, leave the
 * placeholders here and use a secret instead (see README).
 */

export const EMAIL_SETTINGS = {
	// Sender. The domain must be onboarded in Cloudflare Email Service.
	from: {
		email: "forms@yourdomain.com",
		name: "Your Business",
	},

	// Who receives each submission.
	recipients: {
		to: ["client@example.com"], // the client
		cc: ["you@example.com"], // you (leave as [] to skip the CC)
	},

	// Look of the email.
	brand: {
		name: "Your Business", // shown in the email header
		accent: "#4f46e5", // header color (any CSS color)
	},
};
