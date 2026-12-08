export const DIFFICULTY_OPTIONS = [
  {key: 'very_easy', label: 'Very Easy', short: 'Very Easy'},
  {key: 'easy', label: 'Easy', short: 'Easy'},
  {key: 'moderate', label: 'Moderate', short: 'Moderate'},
  {key: 'hard', label: 'Hard', short: 'Hard'},
  {key: 'very_hard', label: 'Very Hard', short: 'Very Hard'},
];

export const DIFFICULTY_KEYS = DIFFICULTY_OPTIONS.map((item) => item.key);

export const FEEDBACK_CATEGORIES = [
  {key: 'problem_rating', label: 'Problem Statement', short: 'Problem'},
  {key: 'judge_rating', label: 'Judge', short: 'Judge'},
  {key: 'hackathon_rating', label: 'Hackathon', short: 'Hackathon'},
  {key: 'platform_rating', label: 'Platform', short: 'Platform'},
];

export const RATING_LABELS = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function difficultyLabel(key) {
  return DIFFICULTY_OPTIONS.find((item) => item.key === key)?.label ?? 'Moderate';
}

export function validateFeedbackSubmission(input) {
  const roundId = String(input?.roundId ?? '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roundId)) {
    return {ok: false, error: 'Invalid round for feedback.'};
  }
  const ratings = {};
  for (const cat of FEEDBACK_CATEGORIES) {
    const val = Number(input?.[cat.key]);
    if (!Number.isInteger(val) || val < 1 || val > 5) {
      return {ok: false, error: `Please rate ${cat.label.toLowerCase()} (1 to 5 stars).`};
    }
    ratings[cat.key] = val;
  }
  const difficultyLevel = String(input?.difficulty_level ?? '').trim();
  if (!DIFFICULTY_KEYS.includes(difficultyLevel)) {
    return {ok: false, error: 'Please select the problem difficulty level.'};
  }
  const comments = String(input?.comments ?? '').trim().slice(0, 1000);
  return {
    ok: true,
    data: {
      roundId,
      problem_rating: ratings.problem_rating,
      difficulty_level: difficultyLevel,
      judge_rating: ratings.judge_rating,
      hackathon_rating: ratings.hackathon_rating,
      platform_rating: ratings.platform_rating,
      comments,
    },
  };
}

export function sentimentFromScore(score) {
  if (score === null || score === undefined) return 'No data';
  if (score >= 4.5) return 'Excellent';
  if (score >= 4.0) return 'Very Good';
  if (score >= 3.3) return 'Good';
  if (score >= 2.5) return 'Fair';
  return 'Needs Attention';
}

export function analyzeFeedbacks(feedbacks, rounds = []) {
  const list = Array.isArray(feedbacks) ? feedbacks : [];
  const totalResponses = list.length;

  const categories = FEEDBACK_CATEGORIES.map((cat) => {
    const counts = [0, 0, 0, 0, 0];
    let sum = 0;
    let positive = 0;
    for (const item of list) {
      const val = Number(item?.[cat.key]);
      if (val >= 1 && val <= 5) {
        counts[val - 1] += 1;
        sum += val;
        if (val >= 4) positive += 1;
      }
    }
    return {
      key: cat.key,
      label: cat.label,
      short: cat.short,
      average: totalResponses ? round2(sum / totalResponses) : 0,
      positiveRate: totalResponses ? Math.round((positive / totalResponses) * 100) : 0,
      counts,
    };
  });

  const overallAverage = totalResponses
    ? round2(categories.reduce((sum, cat) => sum + cat.average, 0) / categories.length)
    : 0;
  const sentiment = totalResponses ? sentimentFromScore(overallAverage) : 'No responses yet';

  const difficultyCounts = new Map(DIFFICULTY_OPTIONS.map((item) => [item.key, 0]));
  for (const item of list) {
    const key = String(item?.difficulty_level ?? '');
    if (difficultyCounts.has(key)) {
      difficultyCounts.set(key, (difficultyCounts.get(key) ?? 0) + 1);
    }
  }
  const difficulty = DIFFICULTY_OPTIONS.map((item) => {
    const count = difficultyCounts.get(item.key) ?? 0;
    return {
      key: item.key,
      label: item.label,
      count,
      percent: totalResponses ? Math.round((count / totalResponses) * 100) : 0,
    };
  });

  const dominantDifficulty = totalResponses
    ? [...difficulty].sort((a, b) => b.count - a.count)[0]
    : null;

  const sortedByAvg = [...categories].sort((a, b) => b.average - a.average);
  const strongestCategory = totalResponses ? sortedByAvg[0] : null;
  const weakestCategory = totalResponses ? sortedByAvg[sortedByAvg.length - 1] : null;

  const orderedRounds = [...rounds].sort(
    (a, b) => (Number(a.position ?? 0) - Number(b.position ?? 0)) || String(a.name ?? '').localeCompare(String(b.name ?? '')),
  );
  const roundMap = new Map(orderedRounds.map((r) => [r.id, r]));
  const grouped = new Map();
  for (const item of list) {
    const rid = item.round_id;
    const bucket = grouped.get(rid) ?? [];
    bucket.push(item);
    grouped.set(rid, bucket);
  }
  const byRoundIds = [
    ...orderedRounds.map((r) => r.id).filter((id) => grouped.has(id)),
    ...[...grouped.keys()].filter((id) => !roundMap.has(id)),
  ];
  const byRound = byRoundIds.map((roundId) => {
    const bucket = grouped.get(roundId) ?? [];
    const avgOf = (key) => round2(bucket.reduce((s, x) => s + Number(x[key] || 0), 0) / bucket.length);
    const problemAvg = avgOf('problem_rating');
    const judgeAvg = avgOf('judge_rating');
    const hackathonAvg = avgOf('hackathon_rating');
    const platformAvg = avgOf('platform_rating');
    return {
      roundId,
      roundName: roundMap.get(roundId)?.name ?? 'Round',
      count: bucket.length,
      average: round2((problemAvg + judgeAvg + hackathonAvg + platformAvg) / 4),
      problemAvg,
      judgeAvg,
      hackathonAvg,
      platformAvg,
    };
  });

  const highlights = [];
  if (totalResponses > 0) {
    highlights.push(
      `Overall participant satisfaction is ${overallAverage.toFixed(2)} / 5 (${sentiment}) across ${totalResponses} submitted ${totalResponses === 1 ? 'response' : 'responses'}.`,
    );
    if (strongestCategory) {
      highlights.push(
        `Highest-rated area: ${strongestCategory.label} at ${strongestCategory.average.toFixed(2)} / 5 (${strongestCategory.positiveRate}% rated 4–5 stars).`,
      );
    }
    if (weakestCategory && strongestCategory && weakestCategory.key !== strongestCategory.key) {
      highlights.push(
        `Top focus area for improvement: ${weakestCategory.label} at ${weakestCategory.average.toFixed(2)} / 5 (${weakestCategory.positiveRate}% rated 4–5 stars).`,
      );
    }
    if (dominantDifficulty) {
      const hardShare = (difficultyCounts.get('hard') ?? 0) + (difficultyCounts.get('very_hard') ?? 0);
      const easyShare = (difficultyCounts.get('very_easy') ?? 0) + (difficultyCounts.get('easy') ?? 0);
      const hardPct = Math.round((hardShare / totalResponses) * 100);
      const easyPct = Math.round((easyShare / totalResponses) * 100);
      if (dominantDifficulty.key === 'moderate') {
        highlights.push(`Difficulty balance looks well-calibrated — ${dominantDifficulty.percent}% of teams rated it Moderate.`);
      } else if (hardPct >= 50) {
        highlights.push(`Challenging round — ${hardPct}% of teams rated the difficulty Hard or Very Hard.`);
      } else if (easyPct >= 50) {
        highlights.push(`Approachable difficulty — ${easyPct}% of teams rated the problem Easy or Very Easy.`);
      } else {
        highlights.push(`Most teams (${dominantDifficulty.percent}%) rated the difficulty as ${dominantDifficulty.label}.`);
      }
    }
    if (byRound.length >= 2) {
      const first = byRound[0];
      const latest = byRound[byRound.length - 1];
      const delta = round2(latest.average - first.average);
      if (delta > 0.15) {
        highlights.push(`Satisfaction improved from ${first.roundName} (${first.average.toFixed(2)}) to ${latest.roundName} (${latest.average.toFixed(2)}).`);
      } else if (delta < -0.15) {
        highlights.push(`Satisfaction dipped from ${first.roundName} (${first.average.toFixed(2)}) to ${latest.roundName} (${latest.average.toFixed(2)}).`);
      } else {
        highlights.push(`Satisfaction remained consistent across rounds (${first.roundName}: ${first.average.toFixed(2)} vs ${latest.roundName}: ${latest.average.toFixed(2)}).`);
      }
    }
  }

  return {
    totalResponses,
    overallAverage,
    sentiment,
    categories,
    strongestCategory,
    weakestCategory,
    difficulty,
    dominantDifficulty,
    byRound,
    highlights,
  };
}
