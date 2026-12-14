'use client';

import * as React from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { SEARCH_SEP as SEP, filtraVoce } from '@/lib/search-filter';

export type SearchSelectItem = { value: string; label: string; icon?: React.ReactNode; hint?: string; keywords?: string };
export type SearchSelectGroup = { heading?: string; items: SearchSelectItem[] };

/**
 * Menu a tendina con ricerca, nello stile della carta: si apre, si scrive e la lista si restringe; frecce + Invio per
 * scegliere. Gruppi con titolo opzionale (es. «Suggerite», poi le aree). Usato nel form del task (Cliente, Tipo di
 * attività, Assegna a).
 */
export const SearchSelect = React.forwardRef<HTMLButtonElement, {
    value?: string | null;
    onChange: (value: string) => void;
    groups: SearchSelectGroup[];
    placeholder: string;
    searchPlaceholder?: string;
    emptyText?: string;
    disabled?: boolean;
    renderValue?: (item: SearchSelectItem) => React.ReactNode;
    id?: string;
    'aria-invalid'?: boolean;
}>(function SearchSelect({ value, onChange, groups, placeholder, searchPlaceholder = 'Scrivi per cercare…', emptyText = 'Nessun risultato', disabled, renderValue, id, ...rest }, ref) {
    const [open, setOpen] = React.useState(false);
    const selected = React.useMemo(() => {
        for (const g of groups) for (const it of g.items) if (it.value === value) return it;
        return null;
    }, [groups, value]);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    ref={ref} id={id} data-ui="field" type="button" role="combobox" aria-expanded={open} aria-invalid={rest['aria-invalid']} disabled={disabled}
                    className={cn(
                        'flex h-10 w-full items-center gap-2 rounded-full border border-input bg-background px-4 text-left text-sm transition-colors',
                        'hover:border-[#77746B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD21F] focus-visible:ring-offset-1',
                        'disabled:cursor-not-allowed disabled:opacity-50',
                    )}
                >
                    <span className={cn('flex min-w-0 flex-1 items-center gap-2 truncate', !selected && 'text-muted-foreground')}>
                        {selected ? (renderValue ? renderValue(selected) : <>{selected.icon}<span className="truncate">{selected.label}</span></>) : placeholder}
                    </span>
                    <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={6}
                className="w-[--radix-popover-trigger-width] min-w-[260px] overflow-hidden rounded-2xl border border-[#DEDAD0] bg-white p-0 text-[#0F0F0D] shadow-[0_12px_32px_-12px_rgba(15,15,13,0.25)]">
                <CommandPrimitive loop filter={filtraVoce}>
                    <div className="flex items-center gap-2 border-b border-[#ECE9E1] px-3.5">
                        <Search className="h-4 w-4 shrink-0 text-[#77746B]" aria-hidden />
                        <CommandPrimitive.Input
                            placeholder={searchPlaceholder}
                            className="h-11 w-full border-0 bg-transparent p-0 text-sm text-[#0F0F0D] shadow-none outline-none ring-0 placeholder:text-[#77746B] focus:border-0 focus:shadow-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
                        />
                    </div>
                    <CommandPrimitive.List className="max-h-[300px] overflow-y-auto overscroll-contain p-1.5">
                        <CommandPrimitive.Empty className="px-3 py-6 text-center text-sm text-[#5A5850]">{emptyText}</CommandPrimitive.Empty>
                        {groups.filter((g) => g.items.length).map((g, gi) => (
                            <CommandPrimitive.Group key={g.heading ?? gi} heading={g.heading}
                                className="[&:not(:first-child)]:mt-1 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-[#F3F1EA] [&:not(:first-child)]:pt-1 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[#77746B]">
                                {g.items.map((it) => {
                                    const on = it.value === value;
                                    return (
                                        <CommandPrimitive.Item
                                            key={`${g.heading ?? gi}-${it.value}`}
                                            value={`${it.label} ${it.keywords ?? ''} ${g.heading ?? ''}${SEP}${it.value}`}
                                            onSelect={() => { onChange(it.value); setOpen(false); }}
                                            className={cn(
                                                'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none',
                                                'data-[selected=true]:bg-[#F3F1EA] aria-selected:bg-[#F3F1EA]',
                                                on && 'font-semibold',
                                            )}
                                        >
                                            {it.icon}
                                            <span className="min-w-0 flex-1 truncate">{it.label}</span>
                                            {it.hint && <span className="shrink-0 text-xs text-[#77746B]">{it.hint}</span>}
                                            {on && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                                        </CommandPrimitive.Item>
                                    );
                                })}
                            </CommandPrimitive.Group>
                        ))}
                    </CommandPrimitive.List>
                </CommandPrimitive>
            </PopoverContent>
        </Popover>
    );
});
