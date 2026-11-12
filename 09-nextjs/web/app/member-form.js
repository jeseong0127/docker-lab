'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function MemberForm() {
  const [name, setName] = useState('');
  const router = useRouter();

  async function handleSubmit(event) {
    event.preventDefault();

    // 브라우저에서 실행되는 코드 → Nginx를 거쳐 Spring Boot로 전달됨
    await fetch('/api/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });

    setName('');
    // 서버 컴포넌트(page.js)를 다시 렌더링하여 목록 갱신
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit}>
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="이름"
        required
      />
      <button type="submit">추가</button>
    </form>
  );
}
