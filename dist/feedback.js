(() => {
  "use strict";

  const dialog = document.getElementById("feedback-dialog");
  if (typeof dialog.showModal !== "function") return;

  const launcher = document.getElementById("feedback-launch");
  const form = document.getElementById("feedback-form");
  const fields = document.getElementById("feedback-fields");
  const message = form.elements.message;
  const counter = document.getElementById("feedback-count");
  const status = document.getElementById("feedback-status");
  const submit = document.getElementById("feedback-submit");
  const close = document.getElementById("feedback-close");

  function updateCount() {
    counter.textContent = message.value.length.toLocaleString("en-US") + " / 2,000 characters";
  }

  function showStatus(state, text) {
    status.dataset.state = state;
    status.textContent = text;
  }

  launcher.hidden = false;
  launcher.addEventListener("click", () => {
    document.getElementById("help-options").open = false;
    dialog.showModal();
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (fields.hidden) {
      fields.hidden = false;
      submit.hidden = false;
      close.textContent = "Close";
      showStatus("", "");
    }
    document.getElementById("help-toggle").focus({ preventScroll: true });
  });
  message.addEventListener("input", () => {
    message.setCustomValidity("");
    updateCount();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (fields.disabled || fields.hidden) return;

    const body = message.value.trim();
    if (!body) message.setCustomValidity("Write a message before sending your feedback.");
    else if (message.value.length > message.maxLength) message.setCustomValidity("Keep your message within 2,000 characters.");
    if (!form.reportValidity()) return;

    const payload = new FormData();
    payload.set("category", form.elements.category.value);
    payload.set("message", body);
    if (form.elements.feature.value) payload.set("feature", form.elements.feature.value);
    const email = form.elements.email.value.trim();
    if (email) payload.set("email", email);
    payload.set("_gotcha", form.elements._gotcha.value);

    fields.disabled = true;
    submit.disabled = true;
    submit.textContent = "Sending…";
    showStatus("pending", "Sending your feedback…");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: payload,
        credentials: "omit",
        referrerPolicy: "strict-origin",
        redirect: "error",
        signal: controller.signal
      });
      if (response.status === 429) {
        showStatus("error", "Too many submissions. Please wait a few minutes and try again.");
        return;
      }
      if (!response.ok) throw new Error("Submission rejected");
      const result = await response.json();
      if (result?.ok !== true && typeof result?.next !== "string") throw new Error("Unconfirmed submission");

      form.reset();
      updateCount();
      fields.hidden = true;
      submit.hidden = true;
      close.textContent = "Done";
      showStatus("success", "Thank you! Formspree accepted your feedback.");
      if (dialog.open) close.focus();
    } catch {
      showStatus("error", "We couldn’t confirm your submission. Your feedback is still here. Check your connection and try again.");
    } finally {
      clearTimeout(timeout);
      fields.disabled = false;
      submit.disabled = false;
      submit.textContent = "Send feedback";
    }
  });
})();
