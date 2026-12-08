/**
 * L2 Pitch Mode Presentation Compiler & Navigation State Machine.
 */

import type { MindMapNode } from '../../types/mindmap.ts';

export type PitchThemeId = 'obsidian' | 'editorial' | 'cobalt';

export interface PitchSlideBullet {
  id: string;
  title: string;
  childCount: number;
  markers?: string[];
  todoChecked?: boolean;
  progress?: number;
  note?: string;
}

export interface PitchSlide {
  id: string;
  kind: 'cover' | 'overview' | 'branch';
  nodeId: string;
  parentSlideIdx: number | null;
  branchRootId: string;
  title: string;
  breadcrumb: string[];
  bullets: PitchSlideBullet[];
  note?: string;
  image?: MindMapNode['image'];
  equation?: string;
}

export function buildPitchSlides(root: MindMapNode): PitchSlide[] {
  const slides: PitchSlide[] = [];

  const countSub = (n: MindMapNode): number =>
    (n.children ?? []).reduce((acc, c) => acc + 1 + countSub(c), 0);

  // Slide 0: Cover
  slides.push({
    id: `slide-cover-${root.id}`,
    kind: 'cover',
    nodeId: root.id,
    parentSlideIdx: null,
    branchRootId: root.id,
    title: root.title || '未命名导图',
    breadcrumb: [],
    bullets: [],
    note: root.note,
    image: root.image,
    equation: root.equation,
  });

  const topBranches = root.children ?? [];
  if (topBranches.length === 0) return slides;

  // Slide 1: Overview of top branches
  const overviewIdx = slides.length;
  slides.push({
    id: `slide-overview-${root.id}`,
    kind: 'overview',
    nodeId: root.id,
    parentSlideIdx: 0,
    branchRootId: root.id,
    title: root.title || '总览',
    breadcrumb: ['总览'],
    bullets: topBranches.map((b) => ({
      id: b.id,
      title: b.title || '未命名',
      childCount: countSub(b),
      markers: b.markers,
      todoChecked: b.todo?.checked,
      progress: b.task?.progress,
      note: b.note,
    })),
    note: root.note,
  });

  // DFS branch slides
  const visitBranch = (
    node: MindMapNode,
    parentSlideIdx: number,
    branchRootId: string,
    crumbs: string[]
  ) => {
    const kids = node.children ?? [];
    const slideIdx = slides.length;
    slides.push({
      id: `slide-${node.id}`,
      kind: 'branch',
      nodeId: node.id,
      parentSlideIdx,
      branchRootId,
      title: node.title || '未命名',
      breadcrumb: crumbs,
      bullets: kids.map((c) => ({
        id: c.id,
        title: c.title || '未命名',
        childCount: countSub(c),
        markers: c.markers,
        todoChecked: c.todo?.checked,
        progress: c.task?.progress,
        note: c.note,
      })),
      note: node.note,
      image: node.image,
      equation: node.equation,
    });

    for (const c of kids) {
      if ((c.children && c.children.length > 0) || c.note || c.image || c.equation) {
        visitBranch(c, slideIdx, branchRootId, [...crumbs, node.title || '未命名']);
      }
    }
  };

  for (const branch of topBranches) {
    visitBranch(branch, overviewIdx, branch.id, [root.title || '总览']);
  }

  return slides;
}

export function pitchNextStep(slides: PitchSlide[], currentIdx: number): number {
  if (slides.length === 0) return 0;
  return Math.min(slides.length - 1, currentIdx + 1);
}

export function pitchPreviousStep(slides: PitchSlide[], currentIdx: number): number {
  if (slides.length === 0) return 0;
  return Math.max(0, currentIdx - 1);
}

export function pitchBackParentTopic(slides: PitchSlide[], currentIdx: number): number {
  const cur = slides[currentIdx];
  if (!cur || cur.parentSlideIdx === null) return 0;
  return Math.max(0, Math.min(slides.length - 1, cur.parentSlideIdx));
}

export function pitchSkipCurrentBranch(slides: PitchSlide[], currentIdx: number): number {
  const cur = slides[currentIdx];
  if (!cur || slides.length === 0) return 0;
  const curBranch = cur.branchRootId;
  for (let i = currentIdx + 1; i < slides.length; i++) {
    if (slides[i].branchRootId !== curBranch) return i;
  }
  return slides.length - 1;
}
