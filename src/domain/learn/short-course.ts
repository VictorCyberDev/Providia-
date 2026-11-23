/** Short-course-specific import path; canonical validators live beside the historical schema
 * so audit, catalogue and grading use one source of truth without a circular import.
 */
export { shortCourseSchema, validateAnyCourse } from "./course";
export type { ShortCourse, AnyCourse } from "./course";
