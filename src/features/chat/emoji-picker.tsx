'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/utils/cn';

const GROUPS = {
  Smileys: '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 🤗 🤭 🤫 🤔 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤕 🥵 🥶 😵 🤯 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😲 😳 🥺 😦 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡',
  Gestures: '👍 👎 👌 🤌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 👀 🧠 🫶',
  Hearts: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 ✨ ⭐ 🌟 🔥 💯 🎉 🎊',
  Nature: '🐶 🐱 🐭 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦋 🐢 🐠 🌸 🌼 🌻 🌹 🌷 🌱 🌿 🍀 🌳 🌴 ☀️ 🌤️ 🌧️ ⛈️ 🌈 🌙 ❄️ 🌊',
  Food: '🍎 🍊 🍋 🍌 🍉 🍇 🍓 🥭 🍍 🥥 🥑 🌽 🥕 🍞 🥐 🧀 🍳 🥞 🍔 🍟 🍕 🌮 🥗 🍜 🍲 🍛 🍣 🍱 🥟 🍚 🍰 🎂 🍪 🍫 🍩 🍦 ☕ 🍵 🧋 🥤',
  Objects: '⚽ 🏀 🏸 🎾 🎮 🎲 🎸 🎧 🎤 🎬 📷 💻 📱 ⌚ 💡 📚 📝 📌 📎 ✅ ❌ ❓ ❗ ⏰ 📅 🚗 🛵 ✈️ 🚀 🏠 🎁 🏆',
} as const;

export function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const [group, setGroup] = useState<keyof typeof GROUPS>('Smileys');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-emoji-toggle]')) onClose();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [onClose]);

  return (
    <div
      ref={ref} role="dialog" aria-label="Emoji"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
      className="animate-rise absolute right-0 bottom-full z-20 mb-2 w-[min(340px,100%)] overflow-hidden rounded-surface border border-line bg-surface shadow-float"
    >
      <div role="tablist" aria-label="Emoji categories" className="scroll-area flex gap-0.5 overflow-x-auto border-b border-line p-1.5">
        {(Object.keys(GROUPS) as Array<keyof typeof GROUPS>).map((name) => (
          <button key={name} type="button" role="tab" aria-selected={group === name} onClick={() => setGroup(name)}
            className={cn('shrink-0 rounded-[6px] px-2.5 py-1.5 text-[12.5px] font-medium', group === name ? 'bg-raised text-ink' : 'text-faint hover:text-ink')}>
            {name}
          </button>
        ))}
      </div>
      <div className="scroll-area grid h-48 grid-cols-8 content-start p-1.5">
        {GROUPS[group].split(' ').map((emoji) => (
          <button key={emoji} type="button" onClick={() => onPick(emoji)} className="flex aspect-square items-center justify-center rounded-[6px] text-[21px] hover:bg-hover">
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
