interface LyricLine {
  time: number
  text: string
}

export function formatLyric(lyric: string, translation: string): string {
  const lines = parseLyric(lyric)
  const translated = parseLyric(translation)
  if (translated.length === 0) return lyric

  const result: LyricLine[] = []
  for (let i = 0, j = 0; i < lines.length && j < translated.length; i++) {
    const time = lines[i].time
    let text = lines[i].text
    while (time > translated[j].time && j + 1 < translated.length) j++
    if (time === translated[j].time && translated[j].text.length) {
      text = `${text} (${translated[j].text})`
    }
    result.push({ time, text })
  }

  return result
    .map(line => {
      const minute = Math.floor(line.time / 60000).toString().padStart(2, '0')
      const second = Math.floor((line.time % 60000) / 1000).toString().padStart(2, '0')
      const millisecond = Math.floor(line.time % 1000).toString().padStart(3, '0')
      return `[${minute}:${second}.${millisecond}]${line.text}`
    })
    .join('\n')
}

function parseLyric(lyric: string): LyricLine[] {
  const result: LyricLine[] = []
  for (const line of lyric.split('\n')) {
    const match = line.match(/^\[(\d{2}):(\d{2}\.\d*)\](.*)$/)
    if (match) {
      result.push({
        time: Math.floor(parseInt(match[1], 10) * 60000 + parseFloat(match[2]) * 1000),
        text: match[3]
      })
    }
  }
  return result.sort((a, b) => a.time - b.time)
}
