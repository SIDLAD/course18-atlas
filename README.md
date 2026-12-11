# Course 18 Atlas

An unofficial, interactive map of the MIT math major (Course 18): plan a degree by field, trace the road to any subject, compare two degrees, and find free resources for each course.

Live site: https://sidlad.github.io/course18-atlas/

Prerequisites come from the MIT Catalog and degree rules from the MIT Math Department's pages (checked October 2026). Not affiliated with or endorsed by MIT; confirm real plans with the department.

## Catalog coverage

The December 2026 inventory covers 199 distinct Course 18 catalog numbers. The Atlas also keeps the grouped 18.100 real-analysis entry used by older degree plans and four prerequisite subjects outside Course 18. Search accepts joint subject numbers. For a rotating special subject such as 18.S096, select the dated matrix-calculus result for the 2023 offering.

The [MIT catalog](https://catalog.mit.edu/subjects/18/) supplies the subject inventory and prerequisite wording. The [Registrar, part A](https://student.mit.edu/catalog/m18a.html) and [part B](https://student.mit.edu/catalog/m18b.html) supply academic-year availability. The [department roadmaps](https://math.mit.edu/academics/undergrad/roadmaps.php) supply field stages. Study paths show one route through the subjects on the map. Permission, outside subjects and other conditions appear in the catalog wording.

To refresh the embedded facts, save those three catalog and Registrar HTML pages locally, then run `python tools/import-catalog.py catalog.html registrar-m18a.html registrar-m18b.html`. The importer checks the catalog IDs against both Registrar pages. Review changes to the department roadmaps, degree rules and archived OCW editions, then rebuild the generated pages.

## Search engines

The app is one page, so `tools/build-seo.mjs` also writes a plain HTML page per subject (`subjects/<id>/`), a subject index, `sitemap.xml` and `robots.txt` from the data in `index.html`. After editing subjects, fields or resources, run:

```
node tools/build-seo.mjs
```

and commit the result. CI fails if you forget.
