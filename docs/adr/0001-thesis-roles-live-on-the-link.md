# Author and Supervisor are roles on a thesis, not kinds of person

A professor can write one thesis (for example their own Ph.D.) and supervise others, and a thesis can have several Authors. So a Person record carries no role. Instead, each link between a Person and a Thesis says whether that Person is an Author or a Supervisor of it. This replaces the v2 model, where each `User` had a single fixed role and a Thesis had exactly one author. That model was a quick fix made after an earlier design was turned down.
