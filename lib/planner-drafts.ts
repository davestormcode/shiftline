// Keep the editable values, including disabled controls during a save. Neither
// the snapshot nor the draft leaves this mounted form.
const savedForms = new WeakMap<HTMLFormElement, string>();

function values(form: HTMLFormElement, clearedName?: string) {
  const fields = Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[name], select[name], textarea[name]"));
  return JSON.stringify(fields.map(field => {
    let value: string | boolean | null = field.value;
    if (field.name === clearedName) value = "";
    else if (field.validity.badInput) value = null; // An incomplete date can still have an empty value.
    else if (field instanceof HTMLInputElement && field.type === "checkbox") value = field.checked;
    return [field.name, value];
  }));
}

export function registerDraftForm(form: HTMLFormElement | null) {
  if (form) savedForms.set(form, values(form));
}

export function acceptJobEntry(form: HTMLFormElement) {
  if (savedForms.has(form)) savedForms.set(form, values(form, "titles"));
}

export function hasPlannerDraft(root: HTMLElement | null) {
  return !!root && Array.from(root.querySelectorAll("form")).some(form => {
    const baseline = savedForms.get(form);
    return baseline !== undefined && baseline !== values(form);
  });
}
