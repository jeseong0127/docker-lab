import MemberForm from './member-form';

// 빌드할 때 미리 페이지를 만들지 않고, 요청이 올 때마다 서버에서 렌더링
export const dynamic = 'force-dynamic';

async function getMembers() {
  // 서버(컨테이너)에서 실행되는 코드 → Compose Network 안의 서비스 이름으로 직접 호출
  const response = await fetch(`${process.env.API_INTERNAL_URL}/api/members`, {
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`API 요청 실패: ${response.status}`);
  }
  return response.json();
}

export default async function Home() {
  let members = [];
  let error = null;

  try {
    members = await getMembers();
  } catch (e) {
    error = e.message;
  }

  return (
    <main>
      <h1>Hello Next.js</h1>
      <p>
        이 페이지는 Next.js가 서버에서 렌더링하고, 회원 목록은 Spring Boot API에서
        가져옵니다.
      </p>

      <MemberForm />

      {error ? (
        <p>회원 목록을 불러오지 못했습니다. ({error})</p>
      ) : (
        <ul>
          {members.map((member) => (
            <li key={member.id}>
              {member.id}. {member.name}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
