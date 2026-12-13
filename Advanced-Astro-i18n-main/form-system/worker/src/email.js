/**
 * Builds the HTML and plain-text bodies for a submission.
 * The HTML is responsive (single column, fluid width) and supports dark mode
 * in clients that honor color-scheme / prefers-color-scheme.
 */

export function buildEmail({ form, values, brand: brandSettings, meta }) {
	const brand = brandSettings?.name || "Website";
	const accent = brandSettings?.accent || "#4f46e5";
	const title = form.subject;
	const submitted = formatDate(meta.submittedAt);

	const rows = form.fields
		.filter((f) => values[f.name] !== undefined && values[f.name] !== "")
		.map((f) => ({ label: f.label, value: values[f.name], multiline: f.type === "textarea" }));

	return {
		subject: `${title}: ${values[form.fields[0].name] ?? "New submission"}`,
		html: renderHtml({ brand, accent, title, rows, submitted, meta }),
		text: renderText({ brand, title, rows, submitted, meta }),
	};
}

function renderHtml({ brand, accent, title, rows, submitted, meta }) {
	const fieldRows = rows
		.map(
			(r) => `
          <tr>
            <td class="field">
              <div class="label">${esc(r.label)}</div>
              <div class="value${r.multiline ? " pre" : ""}">${esc(r.value).replace(/\n/g, "<br>")}</div>
            </td>
          </tr>`,
		)
		.join("");

	return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${esc(title)}</title>
  <style>
    body { margin: 0; padding: 0; width: 100% !important; -webkit-text-size-adjust: 100%; }
    table { border-collapse: collapse; }
    .wrap { width: 100%; background: #eef0f5; padding: 24px 12px; }
    .card { width: 100%; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 14px; overflow: hidden; }
    .header { background: ${accent}; color: #ffffff; padding: 24px 28px; font-family: Arial, Helvetica, sans-serif; }
    .header .brand { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; opacity: .85; }
    .header h1 { margin: 6px 0 0; font-size: 22px; line-height: 1.3; font-weight: 700; }
    .body { padding: 8px 28px 24px; font-family: Arial, Helvetica, sans-serif; }
    .field { padding: 16px 0; border-bottom: 1px solid #e5e7ee; }
    .label { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #6b7280; margin-bottom: 6px; }
    .value { font-size: 16px; line-height: 1.5; color: #111827; word-break: break-word; }
    .value.pre { white-space: normal; }
    .footer { padding: 16px 28px 22px; font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #6b7280; text-align: center; }
    a { color: ${accent}; }

    @media (prefers-color-scheme: dark) {
      .wrap { background: #0b0d12 !important; }
      .card { background: #161a22 !important; }
      .field { border-bottom-color: #2a303c !important; }
      .label { color: #9aa3b5 !important; }
      .value { color: #e6e8ee !important; }
      .footer { color: #9aa3b5 !important; }
    }

    @media only screen and (max-width: 480px) {
      .wrap { padding: 12px 6px !important; }
      .header { padding: 20px 20px !important; }
      .header h1 { font-size: 20px !important; }
      .body { padding: 4px 20px 18px !important; }
      .footer { padding: 14px 20px 18px !important; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td class="header">
          <div class="brand">${esc(brand)}</div>
          <h1>${esc(title)}</h1>
        </td>
      </tr>
      <tr>
        <td class="body">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${fieldRows}
          </table>
        </td>
      </tr>
      <tr>
        <td class="footer">
          Submitted ${esc(submitted)}${meta.country ? ` from ${esc(meta.country)}` : ""}<br>
          Reply to this email to respond directly to the sender.
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

function renderText({ brand, title, rows, submitted, meta }) {
	const lines = [brand, title, "=".repeat(Math.min(title.length, 60)), ""];
	for (const r of rows) {
		lines.push(`${r.label}:`);
		lines.push(r.value, "");
	}
	lines.push("---", `Submitted ${submitted}${meta.country ? ` from ${meta.country}` : ""}`);
	return lines.join("\n");
}

function formatDate(date) {
	return new Intl.DateTimeFormat("en-US", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: "UTC",
	}).format(date) + " UTC";
}

function esc(value) {
	return String(value)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}
