/** Toggles a value in a list, adding it if it's not present, or removing it if it is. */
export function toggleInList<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}
