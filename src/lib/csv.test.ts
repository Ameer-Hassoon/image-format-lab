import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

describe('toCsv', () => {
  it('quotes values that need it and leaves the rest alone', () => {
    expect(toCsv(['name', 'bytes'], [['a, b.jpg', 10], ['say "hi"', 2.5], ['plain', null]])).toBe(
      'name,bytes\r\n"a, b.jpg",10\r\n"say ""hi""",2.5\r\nplain,\r\n',
    )
  })

  it('writes infinite PSNR as inf', () => {
    expect(toCsv(['psnr'], [[Infinity]])).toBe('psnr\r\ninf\r\n')
  })
})
