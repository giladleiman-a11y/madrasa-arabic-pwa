const paths = {
  profile: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1c0-8 16-8 16 0v1",
  target: "M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l9-9m-4 4V3m0 4h4",
  flame: "M12 22C2 22 3 12 7 8l2 4C11 9 13 6 11 2c6 3 9 9 9 13a8 8 0 0 1-8 7Z",
  home: 'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z',
  lessons: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
  pen: 'M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1zM14 5l5 5M4 15l5 5',
  cards: 'M7 8h13q2 0 2 2v9q0 2-2 2H7q-2 0-2-2v-9q0-2 2-2ZM2 16 1 7q0-2 2-2l12-2q2 0 2 2',
  audio: 'M3 14v-4m4 8V6m5 16V2m5 15V7m4 7v-4',
  chat: 'M4 6q0-2 2-2h12q2 0 2 2v8q0 2-2 2H9l-5 4v-4q-0 0 0-2zM8 9h8M8 12h5',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1zm16 0h-2a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h1a1 1 0 0 0 1-1z',
  speaker: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  settings: 'm10 2-.7 2.5-2 .95-2.6-.62-2 3.55L4.6 10v4l-1.9 1.62 2 3.55 2.6-.62 2 .95L10 22h4l.7-2.5 2-.95 2.6.62 2-3.55L19.4 14v-4l1.9-1.62-2-3.55-2.6.62-2-.95L14 2zM15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0',
  check: 'm4 12 5 5L20 6',
  arrow: 'M20 12H4m7 7-7-7 7-7',
  back: 'M4 12h16m-7-7 7 7-7 7',
  left: 'm15 5-7 7 7 7',
  down: 'm5 9 7 7 7-7',
  close: 'm6 6 12 12M6 18 18 6',
  external: 'M14 3h7v7m0-7L10 14m0-9H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-5',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  list: 'M3 5h12M3 12h12M3 19h12M20 5h1m-1 7h1m-1 7h1',
  play: 'M6 4a1 1 0 0 1 1.6-.9l13 8a1.1 1.1 0 0 1 0 1.8l-13 8A1 1 0 0 1 6 20z',
  video: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2zm6 5 5 3-5 3z',
  review: 'M3 4v6h6M3 10a9 9 0 1 1 .5 6M12 7v5l3 2',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0zM16 16l5 5',
  flip: 'M2 10a10 10 0 0 1 18-4l2 3m0-6v6h-6m6 5a10 10 0 0 1-18 4l-2-3m0 6v-6h6'
}

export function icon(name, size = 22) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${name === 'play' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}

// The small lesson vignettes share a warm paper and ink palette.
const art = [
  `<g transform="rotate(-9 50 45)">
    <path fill="#145956" d="M8 24Q34 19 49 34 64 21 94 28L91 73Q69 65 51 77 34 65 8 70Z"/>
    <path fill="#f9c47a" d="M11 22Q34 20 50 32 68 21 91 24L88 67Q62 63 50 73 35 63 12 66Z"/>
    <path fill="#ffebc4" d="M13 16Q37 15 50 32L50 70Q36 58 14 60Z"/>
    <path fill="#ffe1a4" d="M50 32Q67 15 89 19L86 62Q66 58 50 70Z"/>
    <path d="M50 32V70M21 29Q32 28 42 36M21 37Q32 36 42 44M21 45Q32 44 42 52M59 36Q69 28 81 30M59 44Q69 36 81 38M59 52Q69 44 81 46" stroke="#c68b50" stroke-width="2.6"/>
    <path fill="#dc6945" d="M69 24v26l6-6 5 4V21Z"/></g>`,
  `<path fill="#eda740" d="M33 44Q33 23 63 23T94 45Q94 57 83 64L87 77 68 69Q33 70 33 44Z"/>
   <path fill="#bc733b" d="M35 48q6-21 39-21 8 33-29 37Z" opacity=".4"/>
   <path fill="#198881" d="M6 32Q6 9 37 9T69 32Q69 56 33 55L13 64 18 51Q6 46 6 32Z"/>
   <path d="M14 22Q20 15 33 15" fill="none" stroke="#72c5ac" stroke-width="3"/>
   <g fill="#fff7df"><circle cx="24" cy="33" r="4"/><circle cx="37" cy="33" r="4"/><circle cx="50" cy="33" r="4"/></g>`,
  `<ellipse cx="53" cy="70" rx="41" ry="7" fill="#facb8b"/>
    <path fill="none" stroke="#987050" stroke-width="5" d="M68 29Q99 9 82 49L68 56"/>
    <path fill="#df8844" d="M41 25Q50 43 35 59Q23 78 71 70Q85 68 70 48L64 25Z"/>
    <path fill="#f6ac52" d="M48 27Q58 43 43 61Q37 70 60 70Q70 69 61 49L58 26ZM46 33Q23 36 16 16L7 14Q17 46 44 47Z"/>
    <path fill="#9e5839" d="M34 25h36L55 14h-6Z"/><circle cx="52" cy="11" r="4" fill="#bc743d"/>
    <path d="M41 27h24M44 48h26M38 57h37" stroke="#984a30" stroke-width="3"/>
    <path fill="#239186" d="M9 51H36L32 70H15Z"/><ellipse cx="22.5" cy="51" rx="13.5" ry="3.8" fill="#80482f" stroke="#f9dfa7" stroke-width="2"/>
    <path stroke="#ffdc9f" stroke-width="3" fill="none" d="M12 58l5 4 5-4 5 4 7-4"/>`,
  `<g transform="rotate(-12 50 44)"><rect x="9" y="17" width="42" height="53" rx="7" fill="#ecad4b"/><path d="M22 35l10-7v30" stroke="white" stroke-width="6" fill="none"/></g>
   <g transform="rotate(12 65 42)"><rect x="44" y="14" width="42" height="56" rx="7" fill="#418d89"/><path d="M55 34c0-14 22-13 19 0-1 6-18 13-18 21h19" stroke="#fff5d4" stroke-width="6" fill="none"/></g>`,
  `<path fill="#14837a" d="M28 61Q28 16 87 7L80 31 68 35 78 36Q65 60 28 61Z"/><path fill="#72b49a" d="M28 61Q28 16 87 7Z"/>
   <path stroke="#225754" stroke-width="3" d="M18 72 70 23"/><path fill="#e29644" d="M54 50H76V56Q90 63 80 76H49Q41 65 54 56Z"/><path stroke="#975b32" stroke-width="5" d="M53 51H77"/>`,
  `<circle cx="50" cy="43" r="33" fill="#de8549"/><circle cx="50" cy="43" r="26" fill="#fff1cf"/><path d="M50 24V43L65 51" stroke="#1d7775" stroke-width="5" fill="none"/><path d="M15 24Q16 5 34 9M67 9Q88 6 85 24" fill="#1d7775"/>`,
  `<g transform="rotate(-11 50 43)"><rect x="22" y="9" width="52" height="67" rx="7" fill="#227974"/><path d="M32 9V76" stroke="#5bb29e" stroke-width="4"/><rect x="39" y="24" width="28" height="16" rx="3" fill="#fff4cd"/></g><path stroke="#ec9a45" stroke-width="9" d="M67 62 88 24"/><path fill="#804d33" d="M63 60 71 64 62 72Z"/>`,
  `<path d="M23 28H71L79 74H15Z" fill="#e9a543"/><path fill="none" stroke="#995427" stroke-width="5" d="M33 32Q33 0 48 9 60 11 60 32"/><path d="M53 44H86L90 75H49Z" fill="#207a74"/><path stroke="#ffc977" stroke-width="3" fill="none" d="M61 47Q63 23 71 31 78 34 78 47"/>`,
  `<path fill="#217773" d="M35 40L22 78 40 72 46 82 53 51 61 81 69 71 83 76 67 37Z"/><circle cx="51" cy="34" r="28" fill="#e79740"/><circle cx="51" cy="34" r="22" fill="#ffcc64"/><path fill="#fff6db" d="M51 15 57 27 70 30 60 40 62 53 51 46 40 53 42 40 32 30 46 27Z"/>`
]

export function illustration(n) {
  return `<svg class="art" aria-hidden="true" viewBox="0 0 100 90" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="50" cy="44" r="40" fill="${['#fff3df','#e7f5ee','#fff3e3','#faefda','#ecf5ef','#fcefe5'][n%6]}"/>
    ${art[n]}<path d="m10 6 2 6 6 2-6 2-2 6-2-6-6-2 6-2zm76 1 1.5 4.5L92 13l-4.5 1.5L86 19l-1.5-4.5L80 13l4.5-1.5z" fill="#edac45"/>
  </svg>`
}
