import { expect, type Locator } from '@playwright/test';

export async function expectAccordionChevron(toggle: Locator, expanded: boolean) {
  const styles = await toggle.evaluate((element) => {
    const icon = getComputedStyle(element, '::before');
    return {
      content: icon.content,
      width: icon.width,
      height: icon.height,
      mask: icon.maskImage,
      color: icon.backgroundColor,
      textColor: getComputedStyle(element).color,
      transform: icon.transform,
    };
  });
  expect(styles.content).toBe('""');
  expect(styles.width).toBe('16px');
  expect(styles.height).toBe('16px');
  expect(styles.mask).toContain('data:image/svg+xml');
  expect(styles.color).toBe(styles.textColor);
  expect(styles.transform).toBe(expanded
    ? 'matrix(1, 0, 0, 1, 0, 0)'
    : 'matrix(0, -1, 1, 0, 0, 0)');
}
