export const ANYONE = "Anyone";

export function departmentKey(name: string) {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function departmentOptions(names: (string | undefined)[] = []) {
  const options = new Map([[departmentKey(ANYONE), ANYONE]]);
  for (const name of names) {
    if (name?.trim() && !options.has(departmentKey(name))) options.set(departmentKey(name), name);
  }
  return [ANYONE, ...Array.from(options.values()).filter(name => name !== ANYONE).sort((a, b) => a.localeCompare(b, "en-GB"))];
}

export function matchesDepartment(task: { department?: string }, selected: string, includeAnyone = true) {
  const key = departmentKey(task.department || ANYONE);
  return !selected || key === departmentKey(selected) || (includeAnyone && key === departmentKey(ANYONE));
}
