/**
 * Form registry: the ONLY file you edit per project to add or change a form.
 *
 * Each form lists its fields. The Worker validates submissions against these
 * definitions and only emails fields that are listed here. Field `name`
 * must match the `name` attribute of the input in your Astro markup.
 *
 * Recipients are not stored here: they come from environment secrets
 * (CLIENT_EMAIL, DEVELOPER_EMAIL), so they never end up in the public repo.
 *
 * Field types: text | email | tel | textarea | select | checkbox
 *   - select:   add options: [{ value, label }]
 *   - checkbox: multiple values are joined into a list
 */

export const FORMS = {
	contact: {
		subject: "New appointment request",
		successMessage: "Thanks! We've received your request and will be in touch shortly.",
		// Field whose value becomes the Reply-To header, so replying goes straight to the customer.
		replyToField: "email",
		fields: [
			{ name: "name", label: "Name", type: "text", required: true, max: 120 },
			{ name: "email", label: "Email", type: "email", required: true, max: 254 },
			{ name: "phone", label: "Phone", type: "tel", required: true, max: 30 },
			{ name: "find-us", label: "How did you find us?", type: "text", max: 200 },
			{ name: "Message", label: "Message", type: "textarea", required: true, max: 5000 },
		],
	},

	// Example of a select field, for reference when you add more forms:
	// consultation: {
	//   subject: "New consultation request",
	//   successMessage: "Thanks! Your consultation request is in.",
	//   replyToField: "email",
	//   fields: [
	//     { name: "name", label: "Name", type: "text", required: true },
	//     { name: "email", label: "Email", type: "email", required: true },
	//     { name: "service", label: "Service", type: "select", required: true,
	//       options: [
	//         { value: "oil-change", label: "Oil change" },
	//         { value: "brakes", label: "Brakes" },
	//       ] },
	//   ],
	// },
};
