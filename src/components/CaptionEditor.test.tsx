// The nanny's caption editor (a11y plan Task 1; D82). Machine captions mangle names and
// kid-speak ("Maya" → "my uh"), and WCAG captions must be accurate, so the person who spoke gets
// to fix them. When auto-captioning failed or heard no speech, she can type a transcript instead
// so families still get a text alternative.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CaptionEditor } from './CaptionEditor'

const ready = {
  status: 'ready' as const,
  source: 'auto' as const,
  videoPath: 'intro-videos/u/intro.mp4',
  cues: [
    { start: 0, end: 2, text: 'Hi I am my uh.' },
    { start: 2, end: 4, text: 'I love tide pools.' },
  ],
}

describe('CaptionEditor', () => {
  it('lists each caption as a labelled, editable field with its timestamp', () => {
    render(<CaptionEditor captions={ready} onSave={vi.fn()} />)
    expect(screen.getByLabelText('Caption at 0:00')).toHaveValue('Hi I am my uh.')
    expect(screen.getByLabelText('Caption at 0:02')).toHaveValue('I love tide pools.')
  })

  it('saves corrected text, keeps the timings, and marks the captions as edited', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(<CaptionEditor captions={ready} onSave={onSave} />)
    const first = screen.getByLabelText('Caption at 0:00')
    await user.clear(first)
    await user.type(first, 'Hi, I’m Maya.')
    await user.click(screen.getByRole('button', { name: /save captions/i }))
    expect(onSave).toHaveBeenCalledWith({
      status: 'ready',
      source: 'edited',
      videoPath: 'intro-videos/u/intro.mp4',
      cues: [
        { start: 0, end: 2, text: 'Hi, I’m Maya.' },
        { start: 2, end: 4, text: 'I love tide pools.' },
      ],
    })
  })

  it('tells her captions are being made while pending, with nothing to edit yet', () => {
    render(<CaptionEditor captions={{ status: 'pending' }} onSave={vi.fn()} />)
    expect(screen.getByText(/making captions for your video/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull()
  })

  it.each(['failed', 'no_speech'] as const)(
    'offers a typed transcript when status is %s, and saves it',
    async (status) => {
      const user = userEvent.setup()
      const onSave = vi.fn().mockResolvedValue(undefined)
      render(<CaptionEditor captions={{ status, videoPath: 'p', cues: [] }} onSave={onSave} />)
      await user.type(screen.getByLabelText(/what you say in your video/i), 'Hello! Five years with toddlers.')
      await user.click(screen.getByRole('button', { name: /save transcript/i }))
      expect(onSave).toHaveBeenCalledWith({
        status,
        videoPath: 'p',
        cues: [],
        manualTranscript: 'Hello! Five years with toddlers.',
      })
    },
  )

  it('shows the save error instead of failing silently', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('offline'))
    render(<CaptionEditor captions={ready} onSave={onSave} />)
    await user.click(screen.getByRole('button', { name: /save captions/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t save/i)
  })
})
