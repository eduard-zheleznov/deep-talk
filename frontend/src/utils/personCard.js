export const CARD_ID = 'card';

const isOther = (section) => section.id === 'other' || section.label.trim().toLowerCase() === 'другое';
export const isSummary = (section) => section.id === 'summary' || section.label.trim().toLowerCase() === 'итоговое резюме';
const rank = (section) => isSummary(section) ? 2 : isOther(section) ? 1 : 0;

export function cardTemplate(template, ordered = false) {
  const sections = [...template];
  if (!sections.some(isOther)) sections.push({ id: 'other', label: 'Другое' });
  if (!sections.some(isSummary)) sections.push({ id: 'summary', label: 'Итоговое резюме' });
  return ordered ? sections : sections.sort((a, b) => rank(a) - rank(b));
}

export function moveCategory(sections, index, step) {
  const next = index + step;
  if (index < 0 || index >= sections.length || next < 0 || next >= sections.length) return sections;
  const moved = [...sections];
  [moved[index], moved[next]] = [moved[next], moved[index]];
  return moved;
}

export function appendCategory(sections, id) {
  const index = sections.findIndex((item) => rank(item) > 0);
  const next = [...sections];
  next.splice(index < 0 ? next.length : index, 0, { id, label: '', scope: 'person' });
  return next;
}

export function personCard(person) {
  const sections = new Map(cardTemplate(person.template_sections, person.categories_ordered).map((section) => [
    section.id, { ...section, points: [], updated_at: null },
  ]));
  // Keep the original entry and point IDs for editing old notes and recovering offline drafts.
  for (const entry of person.entries) {
    for (const source of entry.sections) {
      if (!sections.has(source.id)) {
        if (!source.points.length) continue;
        sections.set(source.id, { id: source.id, label: source.label, points: [], updated_at: null });
      }
      const section = sections.get(source.id);
      const changed = source.updated_at || (source.points.length ? entry.created_at : null);
      if (changed && (!section.updated_at || Date.parse(changed) > Date.parse(section.updated_at))) {
        section.updated_at = changed;
      }
      for (const point of source.points) {
        section.points.push({ ...point, entryId: entry.id, created_at: point.created_at || entry.created_at });
      }
    }
  }
  for (const section of sections.values()) {
    section.points.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }
  const items = [...sections.values()];
  return person.categories_ordered ? items : items.sort((a, b) => rank(a) - rank(b));
}

export function changeSection(entry, section, change, now) {
  const previous = entry.sections.find((item) => item.id === section.id);
  const next = { id: section.id, label: section.label, updated_at: now, points: change(previous?.points || []) };
  return { ...entry, sections: [...entry.sections.filter((item) => item.id !== section.id), next] };
}
