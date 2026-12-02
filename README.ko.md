# omo-keepwarm

[English](README.md) | 한국어

자리를 비운 세션의 프롬프트 캐시를 대화 턴 없이 데운다. 사용량 한도 대기와 goal 재개는 [omo-keepalive](https://github.com/yjacket/omo-keepalive)가 맡는다. keepalive 없이도 쓸 수 있다.

## 설치와 설정

`omo install git:github.com/yjacket/omo-keepwarm`으로 설치한 뒤 세션을 다시 불러온다. 예전 복사 설치기는 쓰지 않는다. 예전 수동 설치본의 `omo-keepwarm.ts` 스텁이 남아 있다면 이 확장을 켜기 전에 스텁을 지운다. 데우기 기능이 들어 있는 옛 keepalive와 동시에 쓰지 않는다. `~/.omo-keepwarm/config.json`과 ledger, records, status는 그대로 쓴다. 이미 off라면 켜지지 않는다. 기존 데이터 폴더에서 설정 파일을 지운 경우도 off로 유지하며, 새 폴더만 초기화한다. 처음 설치한 대화형 세션의 기본값은 **shadow**다. 판단만 기록하고 요청은 보내지 않는다.

```json
{
  "v": 1,
  "mode": "shadow",
  "lanes": {
    "claude-subscription": { "mode": "on" },
    "codex-subscription": { "mode": "off" }
  }
}
```

- `/keepwarm`: 상태와 오늘·최근 7일(현지 날짜, 오늘 포함) 손익을 본다. 사용자가 돌아와 취소된 요청은 실패로 세지 않는다. 실패 횟수와 최근 7일 안에서 연속으로 실패한 횟수도 표시한다. 상태줄 키는 `omo-keepwarm`이다.
- `/keepwarm set mode on|shadow|off`: 전체 기본값을 바꾼다. on일 때만 조건에 맞는 요청을 보내며, off면 관찰도 요청도 하지 않는다.
- `/keepwarm set lane claude-subscription on`: 전체 설정이 off라도 이 레인은 따로 켠다. `inherit`로 재정의를 지운다. 레인은 구독 종류를 뜻하며, 같은 레인 안의 로그인 계정별 구분은 아니다.
- 기존 만료 시간, 복귀 습관, 검증 여부, 비용 상한, backstop 설정도 적용된다. `node bin/omo-keepwarm.mjs expiry`로 만료 단계를 본다. CLI에는 habit, status, report, calibrate도 있다.

## 손익을 읽는 법

단위는 **캐시 쓰기 토큰으로 환산한 추정치**다. 달러나 구독 청구액이 아니다. 캐시 쓰기 1토큰을 기준으로 Claude 구독은 입력 0.5배·출력 2.5배(1시간 쓰기가 입력의 2배), Codex는 입력 1배·출력 8배다. API 레인은 모델 가격이 있으면 이를 쓰며, 캐시 읽기는 레인의 읽기/쓰기 비용 비율로 환산한다. 실제로 데운 뒤 사람이 돌아온 첫 요청에서 적중이 측정되고 원래 캐시는 만료됐을 것으로 추정될 때만 절감으로 잡는다. 원래 접두부 크기 안에서 읽기 비용을 뺀다. shadow 판단이나 ping 자체의 적중은 절감이 아니다. 사용량 없는 실패는 공짜로 단정하지 않고 비용 미상으로 센다. 순손익은 절감 추정에서 알려진 사용량을 뺀 값이다. 끝나지 않은 에피소드의 ping도 완료한 날에 들어간다.

자동 만료 시간은 복귀 습관에서 출발한다. 레인에서 사용량을 아는 실제 ping이 세 번 이상이면 최근 28일의 접두부 토큰당 실측 비용을 시간마다 반영한다. 비싼 miss가 반복되면 데울 시간이 짧아진다. 수동 만료 시간이 우선한다. keepalive의 세션별 대기 파일이 있으면 이를 읽고, 리셋이 며칠 뒤여도 경제적인 만료 시간과 90% 복귀 시각을 넘기지 않는다. 상한 안에서 마지막으로 데운 캐시가 리셋 전에 식거나 데우지 않아도 리셋까지 유지되면 요청하지 않는다. 리셋이 불명확하거나 지났거나 허용되지 않은 대기에서는 요청을 보내지 않는다. 한도 대기 밖에서 goal이 작업을 기다릴 때에는 omo-health 센서와 데몬이 살아 있고 세션을 깨울 수 있어야 senpi backstop을 붙잡는다.

## 엔진 호환성

Claude는 SDK 세션을 저장하지 않는 fork로 이어 쓰며, 제공자 설정과 요청 옵션 모두에 **세션의 절대 작업 경로**를 넘긴다. Codex는 같은 캐시 키와 `store:false`로 직전 요청을 다시 보낸다. 번들판 omo 5.1.88 이상에서는 Claude 옵션·지문 함수가 공개되지 않아 `fork_builder_unavailable`을 표시하고 일반 턴을 보내지 않는다. API 레인은 검증 여부와 비용 상한을 따른다.

Node 24와 번들 전 omo 5.1.83 엔진을 준비한 뒤 `npm test`로 점검한다. Windows CI는 진짜 Claude 옵션 생성기와 가짜 SDK 전송 경계를 사용하며 실제 캐시 적중 요청은 하지 않는다.
