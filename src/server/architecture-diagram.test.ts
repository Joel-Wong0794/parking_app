import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Keeps docs/architecture.excalidraw honest: it must stay a valid Excalidraw scene, and every API route
 * and every Redis key the server uses must appear in it. When this fails, update the diagram
 * (.claude/skills/update-architecture/SKILL.md), not this test.
 */
type Element = {
  id: string;
  type: string;
  text?: string;
  containerId?: string | null;
  boundElements?: { id: string }[] | null;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
};

const root = process.cwd();
const scene = JSON.parse(readFileSync(join(root, 'docs', 'architecture.excalidraw'), 'utf8')) as {
  type: string;
  elements: Element[];
};
const diagramText = scene.elements.map((element) => element.text ?? '').join('\n');
const serverSource = readdirSync(join(root, 'src', 'server'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
  .map((file) => readFileSync(join(root, 'src', 'server', file), 'utf8'))
  .join('\n');

describe('docs/architecture.excalidraw', () => {
  it('is a valid Excalidraw scene: unique ids, every reference points at an element', () => {
    expect(scene.type).toBe('excalidraw');
    const ids = new Set(scene.elements.map((element) => element.id));
    expect(ids.size).toBe(scene.elements.length);
    const references = scene.elements.flatMap((element) => [
      ...(element.boundElements ?? []).map((bound) => bound.id),
      ...[element.containerId, element.startBinding?.elementId, element.endBinding?.elementId].filter(
        (id): id is string => typeof id === 'string',
      ),
    ]);
    expect(references.filter((id) => !ids.has(id))).toEqual([]);
  });

  it('names every API route', () => {
    const app = readFileSync(join(root, 'src', 'server', 'app.ts'), 'utf8');
    const routes = [...app.matchAll(/app\.(?:get|on)\((?:\[[^\]]*\],\s*)?'(\/[a-z-]+)'/g)].map((m) => m[1]!);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.filter((route) => !diagramText.includes(route))).toEqual([]);
  });

  it('names every Redis key the server uses', () => {
    const fixed = [...serverSource.matchAll(/'([a-z-]+:[a-z-]+)'/g)]
      .map((m) => m[1]!)
      .filter((key) => !key.startsWith('node:'));
    const prefixes = [...serverSource.matchAll(/`([a-z-]+:)\$\{/g)].map((m) => m[1]!);
    expect(fixed.length + prefixes.length).toBeGreaterThan(0);
    expect([...fixed, ...prefixes].filter((key) => !diagramText.includes(key))).toEqual([]);
  });
});
