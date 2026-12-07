import type { FixedKind } from '../types.ts';

/** Loại lịch cố định cần chuẩn bị và đi lại trước khi bắt đầu. */
export const NEEDS_LEAD: ReadonlySet<FixedKind> = new Set<FixedKind>(['school', 'class', 'work', 'commute']);

/** Loại lịch cố định là "buổi chính" trong ngày, dùng để suy ra giờ ăn trưa và giờ về nhà. */
export const ANCHOR_KINDS: ReadonlySet<FixedKind> = new Set<FixedKind>(['school', 'class', 'work']);
