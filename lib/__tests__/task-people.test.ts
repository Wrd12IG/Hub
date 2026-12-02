import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/data';
import { duplicateFields, isAssignedTo, taskPeople } from '@/lib/task-people';

const task = (p: Partial<Task>): Task => ({ id: 'x', title: 'Landing Natale', status: 'In Lavorazione', priority: 'Alta', clientId: 'c', timeSpent: 3600, estimatedDuration: 120, ...p } as Task);

describe('taskPeople / isAssignedTo', () => {
    it('principale per prima, le altre senza doppioni', () => {
        expect(taskPeople(task({ assignedUserId: 'g', assignedUserIds: ['r', 'g', 'v'] }))).toEqual(['g', 'r', 'v']);
        expect(taskPeople(task({ assignedUserIds: ['r'] }))).toEqual(['r']);
        expect(taskPeople(task({}))).toEqual([]);
        expect(isAssignedTo(task({ assignedUserId: 'g', assignedUserIds: ['r'] }), 'r')).toBe(true);
        expect(isAssignedTo(task({ assignedUserId: 'g' }), 'r')).toBe(false);
    });
});

describe('duplicateFields', () => {
    it('copia il lavoro, non la storia', () => {
        const d = duplicateFields(task({ assignedUserId: 'g', assignedUserIds: ['r'], dueDate: '2026-12-05', comments: [{ id: '1', text: 'x', userId: 'g', timestamp: '' }], attachments: [{ url: 'u', filename: 'f', date: '' }], rejectionReason: 'no' }));
        expect(d.title).toBe('Copia di Landing Natale');
        expect(d.status).toBe('Da Fare');
        expect(d.timeSpent).toBe(0);
        expect(d.estimatedDuration).toBe(120);
        expect(d.dueDate).toBeUndefined();
        expect(d.attachments).toEqual([]);
        expect((d as any).comments).toBeUndefined();
        expect((d as any).rejectionReason).toBeUndefined();
        expect(d.assignedUserIds).toEqual(['r']);
    });
});
