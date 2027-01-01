import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { TaskBoardComponent } from './task-board.xd.component';

// happy-dom has no ElementInternals, where <ex-button> keeps its role
installFakeElementInternals();

/**
 * Mounts the example in the document.
 */
function mount(): TaskBoardComponent {
  return createFixture(TaskBoardComponent).element;
}

/**
 * The classes of the list and of its rows.
 */
function classesOf(element: TaskBoardComponent): string[] {
  const list = element.shadowRoot!.querySelector('ul')!;
  return [list.className].concat(Array.from(list.querySelectorAll('li'), row => row.className));
}

describe('TaskBoardComponent', () => {
  afterEach(() => destroyFixtures());

  it('gives the list the class of a string and each row the classes of an object, next to its own', () => {
    const element = mount();

    expect(classesOf(element)).toEqual(['tasks comfortable', 'task done', 'task selected urgent', 'task']);
  });

  it('removes the classes a value no longer holds and adds the new ones', async () => {
    const element = mount();
    element.select(3);
    element.toggle(1);
    element.toggleDensity();
    await whenStable();

    expect(classesOf(element)).toEqual(['tasks compact', 'task', 'task urgent', 'task selected']);
  });
});
