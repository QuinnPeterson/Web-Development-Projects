# Form System

A reusable contact/form pipeline for Astro sites on Cloudflare:

- **Front end** (`client/`): enhances any `<form data-form-system="id">` with a honeypot, a self-hosted "I'm not a robot" check, JSON submission, and status messages. Styled for light and dark mode and responsive.
- **Worker** (`worker/`): validates each submission against the form registry, verifies the check, and sends a responsive HTML email (with plain-text fallback) through Cloudflare Email Service. The client gets the email, and you get a CC.

```
form-system/
├── client/
│   ├── form-system.js   # initFormSystem(): wires up every form on the page
│   ├── captcha.js       # the verification widget (proof-of-work, no third party)
│   └── form-system.css  # themeable via --fs-* variables, dark mode included
└── worker/
    ├── src/index.js     # routes: GET /api/captcha, POST /api/forms/:id
    ├── src/forms.js     # ← the only file you edit per form
    ├── src/captcha.js   # server-side verification of the check
    ├── src/email.js     # responsive HTML + text email builder
    ├── src/email-settings.js  # ← sender, recipients, brand colors and name
    ├── wrangler.toml    # ALLOWED_ORIGINS, email binding, optional KV and routes
    └── package.json
```

## One-time setup

1. **Cloudflare Email Service.** In the Cloudflare dashboard, onboard your sending domain under Email Service (it adds the SPF/DKIM records). The sender address must use that domain.
2. **Edit `worker/src/email-settings.js`.** Set the sender (`from`), the client and your CC (`recipients`), and the brand name and header color (`brand`). Edit this file for all email settings. Then set `ALLOWED_ORIGINS` in `worker/wrangler.toml`.
3. **Set the captcha secret** (run from `form-system/worker`):

   ```powershell
   npx wrangler secret put CAPTCHA_SECRET
   ```

   It should be a long random string. Recipients are in `email-settings.js`, so if the repo is public and you want those addresses hidden, keep placeholders there and move them to a secret.
4. **Deploy the Worker.**

   ```powershell
   cd form-system\worker
   npm install
   npm run deploy
   ```

   Either route it at `yourdomain.com/api/*` (uncomment `routes` in `wrangler.toml`), which avoids CORS, or give it its own subdomain such as `forms.yourdomain.com`.
5. **Point the site at the Worker.** Add to your Astro `.env`:

   ```
   PUBLIC_FORM_ENDPOINT=https://yourdomain.com/api
   ```

   Leave it unset to use `/api` (the route option above).

## Using it on a page

The contact page is already wired (`src/pages/contact.astro`). For any other page, copy the pattern:

```astro
<form method="post" data-form-system="contact">   <!-- id must exist in forms.js -->
  <label>Name <input required type="text" name="name" /></label>
  <label>Email <input required type="email" name="email" /></label>
  <button type="submit">Send</button>
</form>

<script>
  import { initFormSystem } from "../../form-system/client/form-system.js";
  import "../../form-system/client/form-system.css";
  initFormSystem({ base: import.meta.env.PUBLIC_FORM_ENDPOINT || "/api" });
</script>
```

Rules: each input's `name` must match a field in `forms.js`. Put the submit button in the form (the widget is inserted just above it).

## Adding or changing a form

Open `worker/src/forms.js` and add an entry:

```js
quote: {
  subject: "New quote request",
  successMessage: "Thanks! We'll send your quote shortly.",
  replyToField: "email",
  fields: [
    { name: "name",    label: "Name",    type: "text",     required: true, max: 120 },
    { name: "email",   label: "Email",   type: "email",    required: true },
    { name: "vehicle", label: "Vehicle", type: "select", required: true,
      options: [{ value: "sedan", label: "Sedan" }, { value: "suv", label: "SUV" }] },
    { name: "details", label: "Details", type: "textarea", max: 3000 },
  ],
},
```

Then on the page, `<form data-form-system="quote">`. Redeploy the Worker with `npm run deploy`. Unknown fields are dropped, so only what you declare gets emailed. Field types: `text`, `email`, `tel`, `textarea`, `select`, `checkbox` (multiple checked values are joined into one line).

## Reusing in another project

Copy the whole `form-system/` folder into the new project (or keep it in its own repo and add it as a git submodule). Then do the one-time setup: edit `email-settings.js` with that project's sender and recipients, set its secret, and register its forms in `forms.js`. The Worker is separate per site, so each project gets its own secrets and sender.

## Security notes

- **Form Shield** is a self-hosted check. Each attempt needs a signed token from the Worker and a proof-of-work solve (about a second in a normal browser), and tokens expire after 5 minutes. Scripts that skip the widget are rejected. It's an independent mechanism, not Google reCAPTCHA. It doesn't use Google's branding or service.
- **Replay:** without a KV binding, a solved token can be reused within its 5-minute life. For stricter use, create `CAPTCHA_KV` and uncomment the binding in `wrangler.toml`.
- **Honeypot:** bots that fill the hidden `fs_website` field get a fake success and no email.
- **Rate limiting:** add a Rate Limiting rule in the Cloudflare dashboard for `/api/forms/*` (for example 10 requests per minute per IP). It's a free, zero-code way to slow abuse.
- **Email injection:** values are cleaned of control characters, and HTML is escaped in the email.

## Limits to know

- The Worker's email payload follows the Cloudflare Email Service Workers API (`env.SEND_EMAIL.send({ to, cc, from, reply_to, subject, html, text })`). Email Service is evolving, so check the current docs if `send` errors on deploy.
- The French page (`src/pages/fr/contact.astro`) still needs the same two changes: the `data-form-system="contact"` attribute and the `<script>` block.
