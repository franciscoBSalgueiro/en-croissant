import type { Outcome, Score, ScoreValue } from "@/domain/tree";
import type { Outcome as GeneratedOutcome, Score as GeneratedScore } from "@/bindings/generated";

type Assert<T extends true> = T;
type AssertFalse<T extends false> = T;
type Extends<From, To> = [From] extends [To] ? true : false;

type GeneratedScoreFitsDomain = Assert<Extends<GeneratedScore, Score>>;
type DomainOutcomeFitsGenerated = Assert<Extends<Outcome, GeneratedOutcome>>;
type GeneratedOutcomeFitsDomain = Assert<Extends<GeneratedOutcome, Outcome>>;

type ApiScoreValue = Exclude<ScoreValue, { type: "dtz" }>;
type ApiScore = Omit<Score, "value"> & { value: ApiScoreValue };
type NarrowedDomainScoreFitsGenerated = Assert<Extends<ApiScore, GeneratedScore>>;
type DomainScoreNeedsNarrowing = AssertFalse<Extends<Score, GeneratedScore>>;
