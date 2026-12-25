/**
 * 2027학년도 수시 학종 대학별 서류평가 요소·비율 순수 모듈
 * - 출처: raw/학종평가_인스팅트.xlsx (173행, 9개 대학 / 10개 대학·캠퍼스, 56개 전형·세부트랙)
 * - 원칙: 비율 공란(서울대 15행, 한양대 서울 24행)은 null/공란으로 엄격 유지 (0%·동일 배점 가정 금지)
 * - 한양대(서울)과 한양대(ERICA)는 평가체계가 달라 univId(u_205 vs u_204)로 분리 유지
 */

export function findHolisticReviewByUnivId(holisticData, univId) {
  if (!holisticData || !Array.isArray(holisticData.universities) || !univId) return null;
  return holisticData.universities.find((u) => u.univId === univId) || null;
}

export function getHolisticReviewUnivLabels(holisticData) {
  if (!holisticData || !Array.isArray(holisticData.universities)) return [];
  return holisticData.universities.map((u) => u.univLabel);
}

export function filterHolisticReviewUniversities(holisticData, selectedLabel = "전체") {
  if (!holisticData || !Array.isArray(holisticData.universities)) return [];
  if (!selectedLabel || selectedLabel === "전체") return holisticData.universities;
  return holisticData.universities.filter((u) => u.univLabel === selectedLabel);
}

/**
 * 학종 서류평가 JSON 정합성 검증 (테스트 공용)
 */
export function validateHolisticReviewData(holisticData) {
  const errors = [];
  if (!holisticData || !holisticData.meta || !Array.isArray(holisticData.rows) || !Array.isArray(holisticData.universities)) {
    return { valid: false, errors: ["holisticReview 데이터 구조가 올바르지 않습니다."] };
  }

  if (holisticData.rows.length !== 173) {
    errors.push(`전체 행 수가 173이 아닙니다: ${holisticData.rows.length}`);
  }
  if (holisticData.universities.length !== 10) {
    errors.push(`대학/캠퍼스 수가 10이 아닙니다: ${holisticData.universities.length}`);
  }

  let filled = 0;
  let blank = 0;
  for (const r of holisticData.rows) {
    if (!r.univLabel || !r.trackName || !r.element) {
      errors.push(`필수 필드 누락: ${r.id}`);
    }
    if (!/^https?:\/\//.test(r.sourceUrl || "")) {
      errors.push(`출처 URL 누락/형식 오류: ${r.id}`);
    }
    if (r.ratio === null) {
      blank += 1;
      if (r.ratioText !== "") {
        errors.push(`비율 공란 행에 ratioText가 비어있지 않음: ${r.id} (${r.ratioText})`);
      }
    } else {
      filled += 1;
      if (typeof r.ratio !== "number" || r.ratio <= 0 || r.ratio > 100) {
        errors.push(`비율 수치 범위 오류: ${r.id} (${r.ratio})`);
      }
    }
  }

  if (filled !== 134) errors.push(`수치 행 수가 134가 아닙니다: ${filled}`);
  if (blank !== 39) errors.push(`공란 행 수가 39가 아닙니다: ${blank}`);

  let trackCount = 0;
  for (const u of holisticData.universities) {
    for (const t of u.tracks || []) {
      trackCount += 1;
      const nums = t.elements.filter((e) => e.ratio !== null).map((e) => e.ratio);
      if (nums.length > 0) {
        if (nums.length !== t.elements.length) {
          errors.push(`전형 내 비율 일부만 존재: ${u.univLabel} ${t.trackName}`);
        }
        const sum = nums.reduce((a, b) => a + b, 0);
        if (sum !== 100) {
          errors.push(`서류평가 비율 합계 100% 불일치: ${u.univLabel} ${t.trackName} (${sum}%)`);
        }
      }
    }
  }

  if (trackCount !== 56) errors.push(`전형·세부트랙 수가 56이 아닙니다: ${trackCount}`);

  return { valid: errors.length === 0, errors };
}
