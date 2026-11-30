# Lunch Bites

[Try it out!](https://bagchisu.github.io/lunch-bites/)

[Lunch Money](https://lunchmoney.app/) is a personal finance and budgeting website which organizes expenses into hierarchical [categories](https://lunchmoney.app/features/categories-tags) and associates [budgets](https://lunchmoney.app/features/budgeting/) with them. This web application, **Lunch Bites** consists experimental utilities using the [Lunch Money API](https://lunchmoney.dev/v2/docs). Authentication and API access is centralized, so that the utilities can focus only on the business logic based on the retrieved data. All data from Lunch Money API is read-only.

Here are the current set of utilities:

## Tree map of expenses

![expenses treemap example](./docs/expenses_treemap.png)

A [Tree map](https://en.wikipedia.org/wiki/Treemapping) helps to visualize the amount spent in each category as rectangles whose areas are in proportion to the total. It has the following features:

- color of a rectangle is based on the portion of the budget spent in that category,
- drill down and roll up the category hierarchy,
- show the transactions that went into each category or its sub-categories

This can be viewed for the current and last month.

## Cash flow in cash accounts

![cash flow example](./docs/cash_flow.png)

This utility looks at recurring income and expenses in cash accounts for the next 30 days to predict the expected balance in each cash account and whether the account needs replenishing in order to avoid overdraft.

That's it for now! Stay tuned for other utilities.

See [SECURITY.md](./SECURITY.md) for security policy and [INSTALL.md](./INSTALL.md) for installation and development.
