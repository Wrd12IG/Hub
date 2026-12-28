import { describe, expect, it } from 'vitest'
import { buildBriefReviewPrompt, normalizeBriefReview } from '@/lib/brief-ai'

const brief = { title: 'Post Natale', request: 'post per natale', toneOfVoice: 'amichevole' }

describe('proposte AI sulla richiesta', () => {
  it('tiene solo campi ammessi, diversi e al massimo uno per campo', () => {
    const r = normalizeBriefReview({
      summary: 'Più chiara',
      suggestions: [
        { field: 'request', value: 'Vogliamo 3 post per Natale rivolti ai clienti di Bergamo', why: 'Obiettivo concreto' },
        { field: 'request', value: 'doppione', why: '' },
        { field: 'toneOfVoice', value: 'amichevole', why: 'uguale' },
        { field: 'contactPerson', value: 'Mario', why: 'non ammesso' },
        { field: 'budget', value: '1000', why: 'non ammesso' },
      ],
      questions: ['Quanti post?', '', 'Che formato?'],
    }, brief)
    expect(r.suggestions.map((s) => s.field)).toEqual(['request'])
    expect(r.suggestions[0].label).toBe('Obiettivo')
    expect(r.questions).toEqual(['Quanti post?', 'Che formato?'])
    expect(r.summary).toBe('Più chiara')
  })
  it('senza proposte niente riassunto', () => {
    expect(normalizeBriefReview({ summary: 'x', suggestions: [] }, brief).summary).toBe('')
    expect(normalizeBriefReview(null, brief).suggestions).toEqual([])
  })
  it('il prompt contiene i campi e vieta di inventare', () => {
    const p = buildBriefReviewPrompt(brief, { clientName: 'Sarco', services: ['Social'] })
    expect(p).toContain('post per natale')
    expect(p).toContain('Non inventare')
  })
})
