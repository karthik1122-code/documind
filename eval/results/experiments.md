### Retrieval experiments (sections 800, judged on the dev half)

Dev half: 18 answerable questions. Test half: 17. One question is worth 5.6% on dev and 5.9% on test.

| Variant | dev recall@1 | dev recall@3 | dev MRR | test recall@1 | test recall@3 | test MRR | Dev change vs shipped (questions at @1 / @3) |
|---|---|---|---|---|---|---|---|
| Shipped: BM25s + LSA (RRF) + reranker | 55.6% | 77.8% | 0.65 | 88.2% | 94.1% | 0.926 | baseline |
| BM25s + feedback (RM3 defaults), alone | 55.6% | 83.3% | 0.69 | 76.5% | 94.1% | 0.868 | 0 / +1 |
| Feedback replaces BM25s: PRF + LSA (RRF) + reranker | 50.0% | 77.8% | 0.622 | 88.2% | 94.1% | 0.926 | -1 / 0 |
| Feedback added: BM25s + PRF + LSA (RRF) + reranker | 50.0% | 77.8% | 0.622 | 88.2% | 94.1% | 0.924 | -1 / 0 |
| LSA 100 dims instead of 50: BM25s + LSA (RRF) + reranker | 50.0% | 77.8% | 0.622 | 88.2% | 94.1% | 0.924 | -1 / 0 |
| Unstemmed BM25 added: BM25 + BM25s + LSA (RRF) + reranker | 55.6% | 77.8% | 0.65 | 88.2% | 94.1% | 0.926 | 0 / 0 |
