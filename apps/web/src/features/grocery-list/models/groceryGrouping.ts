import { toTitleCase } from '../../../shared/utils/titleCase';
import type { GroceryItem } from '../services/groceryListApi';

export interface GroceryItemGroup {
  name: string;
  items: GroceryItem[];
}

export function groupGroceryItems(
  items: GroceryItem[],
  selectedStoreId: string | null,
): GroceryItemGroup[] {
  const groupedItems = new Map<string, GroceryItem[]>();

  items
    .filter((item) => item.state === 'outstanding')
    .forEach((item) => {
      const groupName = getGroupName(item, selectedStoreId);
      const groupItems = groupedItems.get(groupName) ?? [];
      groupItems.push(item);
      groupedItems.set(groupName, groupItems);
    });

  return [...groupedItems.entries()]
    .sort(([first], [second]) =>
      groupPriority(first) - groupPriority(second)
      || first.localeCompare(second, undefined, { numeric: true })
      || first.localeCompare(second))
    .map(([name, groupItems]) => ({
      name,
      items: groupItems.sort((first, second) =>
        toTitleCase(first.name).localeCompare(toTitleCase(second.name))
        || first.id.localeCompare(second.id)),
    }));
}

function groupPriority(name: string): number {
  switch (name.trim().toLocaleLowerCase()) {
    case 'produce': return 0;
    case 'uncategorised': return 2;
    case 'not stocked here': return 3;
    default: return 1;
  }
}

function getGroupName(item: GroceryItem, selectedStoreId: string | null): string {
  if (selectedStoreId === null) {
    return 'Uncategorised';
  }

  const mapping = item.storeMappings.find((entry) => entry.storeId === selectedStoreId);
  if (mapping?.state === 'notStocked') {
    return 'Not stocked here';
  }
  if (mapping?.state === 'mapped' && mapping.departmentName) {
    return toTitleCase(mapping.departmentName);
  }
  if (item.ingredientId === null
    && item.adHocStoreId === selectedStoreId
    && item.adHocDepartmentName) {
    return toTitleCase(item.adHocDepartmentName);
  }
  return 'Uncategorised';
}
