/**
 * Guided tours (mockups `22a`-`22i`, `23g`; Jose, 2026-10-11). The first time
 * the app opens with accounts in it, and the first time a person reaches a
 * part with something to learn, a short tour: the screen dims, one thing is
 * lit, a bubble says what it does, with "Siguiente", the step it is on and
 * "Omitir". Each tour is shown once; Más → Preferencias → Guías turns them off,
 * replays the first one and brings them all back.
 *
 * What a tour lights is found by `data-tour="..."` on the element, so a screen
 * only marks its parts and never knows a tour exists. Which tours were seen is
 * a preference of this device (localStorage), like the theme: it is not data,
 * and losing it only shows a tour again.
 */

import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

import type { TranslationKey } from '../i18n/translations';
import { parseSeenVersions, stepsToShow, versionOf } from './tour-versions';


export interface TourStep {
  /**
   * What is lit: the `data-tour` value of an element, or a CSS selector
   * (`sel`) when the screen carries no mark of its own. Neither is a card in
   * the middle of the screen, saying what the screen is for.
   */
  target?: string;
  sel?: string;
  title: TranslationKey;
  text: TranslationKey;
  /**
   * The version of the tour this step arrived with (Jose, 2026-10-14: every
   * update brings its guide). Someone who saw the tour before sees only the
   * steps newer than what they saw, once, marked "Nuevo"; a new person sees
   * them all. Leave it out on the steps a tour was born with.
   */
  since?: number;
}

interface Tour { welcome?: { title: TranslationKey; text: TranslationKey }; steps: TourStep[] }

const TOUR_LIST = {
  home: {
    welcome: { title: 'tour.home.welcome.title', text: 'tour.home.welcome.text' },
    steps: [
      // 2026-10-20: the + also asks the assistant and makes an account (38a, 39a);
      // 2026-10-22: "Lo que más registras".
      { target: 'plus', title: 'tour.home.plus.title', text: 'tour.home.plus.text', since: 14 },
      { target: 'scope', title: 'tour.home.scope.title', text: 'tour.home.scope.text', since: 8 },
      { target: 'hero', title: 'tour.home.hero.title', text: 'tour.home.hero.text' },
      // 2026-11-09: Pendientes and "Puedes gastar hoy" folded into one line of the card (56b).
      { sel: 'app-movements .figures .glance', title: 'tour.home.fold.title', text: 'tour.home.fold.text', since: 21 },
      // 2026-10-29: a new app's first steps (44a).
      { sel: 'app-movements app-first-steps .ui-card', title: 'tour.home.steps.title', text: 'tour.home.steps.text', since: 16 },
      // 2026-11-11: reading the bank's notices offered on Inicio (57g); since
      // 2026-11-19 a row of Pendientes, said on the card's folded line.
      { sel: 'app-movements .figures .glance', title: 'tour.home.invite.title', text: 'tour.home.invite.text', since: 24 },
      // 2026-10-14: the eye that hides every amount.
      { sel: 'app-movements app-amounts-eye', title: 'tour.home.eye.title', text: 'tour.home.eye.text', since: 3 },
      { sel: 'app-movements .figures .quick button.ui-round', title: 'tour.home.actions.title', text: 'tour.home.actions.text', since: 18 },
      // 2026-10-22: what can be spent today, and how (idea 1);
      // 2026-10-28: one account chosen shows that account's money alone.
      { sel: 'app-movements app-safe-today .today', title: 'tour.home.today.title', text: 'tour.home.today.text', since: 20 },
      // 2026-10-29: the card's credit in one line under its bar (49c).
      { sel: 'app-movements .figures .credit-line', title: 'tour.home.card.title', text: 'tour.home.card.text', since: 17 },
      { sel: 'app-movements app-spending-chart .box', title: 'tour.home.donut.title', text: 'tour.home.donut.text', since: 4 },
      // 2026-10-29: what is not spending, under its own heading (49b).
      { sel: 'app-movements app-spending-chart .others-head', title: 'tour.home.others.title', text: 'tour.home.others.text', since: 17 },
      // 2026-10-19: the assistant, on every screen (39p).
      { sel: 'app-movements app-ask-button button', title: 'tour.home.ask.title', text: 'tour.home.ask.text', since: 5 },
      { target: 'faces', title: 'tour.home.faces.title', text: 'tour.home.faces.text' },
      { target: 'tabs', title: 'tour.home.tabs.title', text: 'tour.home.tabs.text' },
      // 2026-10-22: the shortcuts of the app's icon (a card in the middle).
      { title: 'tour.home.shortcuts.title', text: 'tour.home.shortcuts.text', since: 9 },
      // The phone held sideways (58, 2026-11-18): a card in the middle, nothing to light.
      { title: 'tour.home.sideways.title', text: 'tour.home.sideways.text', since: 24 },
      // 2026-11-25: the widget on the phone's home screen (59a): a card in the middle.
      { title: 'tour.home.widget.title', text: 'tour.home.widget.text', since: 25 },
      { target: 'more', title: 'tour.home.end.title', text: 'tour.home.end.text' },
    ],
  },
  attention: {
    // 2026-10-29: one line, its rows in a sheet (49a, 49f).
    steps: [{ target: 'attention', title: 'tour.attention.title', text: 'tour.attention.text', since: 2 }],
  },
  yields: {
    steps: [
      // 2026-10-29: one figure on top and three tabs (47a-47q): reworded.
      { target: 'yields-figure', title: 'tour.yields.figure.title', text: 'tour.yields.figure.text', since: 3 },
      { target: 'yields-tabs', title: 'tour.yields.tabs.title', text: 'tour.yields.tabs.text', since: 3 },
      { target: 'yields-products', title: 'tour.yields.products.title', text: 'tour.yields.products.text' },
      // 2026-10-19: adding a product, first on the list and asked step by step (38b-38h).
      // 2026-12-02: the rate's and the bonus's dates, asked when creating too.
      { target: 'yields-add-product', title: 'tour.yields.add.title', text: 'tour.yields.add.text', since: 4 },
      // 2026-12-11: moving the interest into the balance, from Intereses.
      { target: 'yields-tabs', title: 'tour.yields.cashIn.title', text: 'tour.yields.cashIn.text', since: 5 },
      // 2026-12-03: an account's movements can be ordered by date or by amount.
      { title: 'tour.yields.order.title', text: 'tour.yields.order.text', since: 6 },
    ],
  },
  // Every other screen, the first time it is opened (Jose, 2026-10-12:
  // "toooodas las posibles pantallas"). Opened by the route (ROUTE_TOURS),
  // the movement form by itself.
  more: {
    steps: [
      { title: 'tour.more.1.title', text: 'tour.more.1.text', since: 8 },
      // 2026-11-12: regrouped - the everyday, money put to grow, analysis, the data.
      { target: 'more-finances', title: 'tour.more.2.title', text: 'tour.more.2.text', since: 8 },
      { target: 'more-grow', title: 'tour.more.12.title', text: 'tour.more.12.text', since: 8 },
      { target: 'more-stocks', title: 'tour.more.11.title', text: 'tour.more.11.text', since: 7 },
      { target: 'more-tools', title: 'tour.more.4.title', text: 'tour.more.4.text', since: 8 },
      { target: 'more-report', title: 'tour.more.10.title', text: 'tour.more.10.text', since: 6 },
      { target: 'more-data', title: 'tour.more.3.title', text: 'tour.more.3.text', since: 8 },
      { target: 'more-prefs', title: 'tour.more.5.title', text: 'tour.more.5.text' },
      { target: 'more-prefs', title: 'tour.more.6.title', text: 'tour.more.6.text', since: 2 },
      // 2026-10-15: Finance Pro, what is free and what is paid (34f).
      { target: 'more-pro', title: 'tour.more.7.title', text: 'tour.more.7.text', since: 3 },
      // 2026-10-22: reminders, now under Tu día a día.
      { target: 'more-finances', title: 'tour.more.8.title', text: 'tour.more.8.text', since: 4 },
      // 2026-10-22: reporting a fault or an idea, under Ayuda.
      { target: 'more-help', title: 'tour.more.9.title', text: 'tour.more.9.text', since: 5 },
    ],
  },
  // Bolsa de valores (2026-11-12).
  stocks: {
    steps: [
      { target: 'stocks-hero', title: 'tour.stocks.1.title', text: 'tour.stocks.1.text' },
      { sel: 'app-stocks .ui-hero .status', title: 'tour.stocks.2.title', text: 'tour.stocks.2.text', since: 2 },
      { target: 'stocks-new', title: 'tour.stocks.3.title', text: 'tour.stocks.3.text', since: 2 },
      { target: 'stocks-faces', title: 'tour.stocks.4.title', text: 'tour.stocks.4.text', since: 2 },
      // 2026-11-19: each broker apart.
      { target: 'stocks-broker', title: 'tour.stocks.5.title', text: 'tour.stocks.5.text', since: 3 },
      // 2026-11-19: alerts for strong moves, in the prices' sheet (opened from the status line).
      { sel: 'app-stocks .ui-hero .status', title: 'tour.stocks.6.title', text: 'tour.stocks.6.text', since: 4 },
      // 2026-11-19: the return of each month, and a company's own figures.
      { target: 'stocks-faces', title: 'tour.stocks.7.title', text: 'tour.stocks.7.text', since: 5 },
    ],
  },
  reminders: {
    steps: [
      { title: 'tour.reminders.1.title', text: 'tour.reminders.1.text' },
      { target: 'reminders-new', title: 'tour.reminders.2.title', text: 'tour.reminders.2.text' },
      { target: 'reminders-suggest', title: 'tour.reminders.3.title', text: 'tour.reminders.3.text' },
      { target: 'reminders-list', title: 'tour.reminders.4.title', text: 'tour.reminders.4.text' },
      // 2026-10-22: any hour and minute, and what Android must allow to ring.
      { title: 'tour.reminders.5.title', text: 'tour.reminders.5.text', since: 2 },
      { sel: 'app-reminders .ui-list.test', title: 'tour.reminders.6.title', text: 'tour.reminders.6.text', since: 3 },
    ],
  },
  pro: {
    steps: [
      { target: 'pro-perks', title: 'tour.pro.1.title', text: 'tour.pro.1.text' },
      { target: 'pro-prices', title: 'tour.pro.2.title', text: 'tour.pro.2.text' },
      { target: 'pro-status', title: 'tour.pro.3.title', text: 'tour.pro.3.text', since: 2 },
    ],
  },
  view: {
    steps: [
      { title: 'tour.view.1.title', text: 'tour.view.1.text' },
      { target: 'view-screens', title: 'tour.view.2.title', text: 'tour.view.2.text' },
      // 2026-10-15: the bottom bar's buttons are chosen here too (33a).
      { target: 'view-bar', title: 'tour.view.3.title', text: 'tour.view.3.text', since: 2 },
    ],
  },
  bar: {
    steps: [
      { target: 'bar-preview', title: 'tour.bar.1.title', text: 'tour.bar.1.text' },
      { target: 'bar-buttons', title: 'tour.bar.2.title', text: 'tour.bar.2.text' },
    ],
  },
  accounts: {
    steps: [
      { sel: 'app-accounts app-accounts-faces', title: 'tour.accounts.1.title', text: 'tour.accounts.1.text' },
      { sel: 'app-accounts section.worth', title: 'tour.accounts.2.title', text: 'tour.accounts.2.text' },
      { sel: 'app-accounts .worth .sides', title: 'tour.accounts.6.title', text: 'tour.accounts.6.text', since: 5 },
      { sel: 'app-accounts .ui-list.accounts', title: 'tour.accounts.3.title', text: 'tour.accounts.3.text' },
      { sel: 'app-accounts .ui-bigtitle .ui-pill', title: 'tour.accounts.4.title', text: 'tour.accounts.4.text' },
      { title: 'tour.accounts.5.title', text: 'tour.accounts.5.text', since: 7 },
      { title: 'tour.accounts.7.title', text: 'tour.accounts.7.text', since: 6 },
      { title: 'tour.accounts.8.title', text: 'tour.accounts.8.text', since: 8 },
      // 2026-12-21: whose an account is, and whether its bank still charges the 4x1000 between one's own accounts.
      { title: 'tour.accounts.9.title', text: 'tour.accounts.9.text', since: 9 },
    ],
  },
  currencies: {
    steps: [
      { sel: 'app-currencies section.trm', title: 'tour.currencies.1.title', text: 'tour.currencies.1.text' },
      { sel: 'app-currencies .refresh', title: 'tour.currencies.2.title', text: 'tour.currencies.2.text' },
      { sel: 'app-currencies .ui-titlebar .ui-pill', title: 'tour.currencies.3.title', text: 'tour.currencies.3.text' },
      { sel: 'app-currencies .ui-list.yours .ui-row:nth-child(2)', title: 'tour.currencies.4.title', text: 'tour.currencies.4.text', since: 2 },
      { target: 'main-currency', title: 'tour.currencies.5.title', text: 'tour.currencies.5.text', since: 3 },
      // 2026-10-19: a currency no account uses can be removed (37e-37g).
      { title: 'tour.currencies.6.title', text: 'tour.currencies.6.text', since: 4 },
      // 2026-11-03: the TRM is one value per day, said apart from the dollar's price.
      { sel: 'app-currencies section.trm', title: 'tour.currencies.7.title', text: 'tour.currencies.7.text', since: 5 },
    ],
  },
  report: {
    steps: [
      { sel: 'app-report .ui-seg.which', title: 'tour.report.1.title', text: 'tour.report.1.text' },
      { sel: 'app-report .account-row', title: 'tour.report.2.title', text: 'tour.report.2.text' },
      { sel: 'app-report .ui-period', title: 'tour.report.3.title', text: 'tour.report.3.text', since: 2 },
      { sel: 'app-report section.block', title: 'tour.report.4.title', text: 'tour.report.4.text' },
      { sel: 'app-report .ui-bigtitle .ui-round', title: 'tour.report.5.title', text: 'tour.report.5.text' },
      { title: 'tour.report.6.title', text: 'tour.report.6.text', since: 3 },
    ],
  },
  categories: {
    steps: [
      { sel: 'app-categories section.side', title: 'tour.categories.1.title', text: 'tour.categories.1.text' },
      { sel: 'app-categories .tools .ui-seg', title: 'tour.categories.2.title', text: 'tour.categories.2.text' },
      { sel: 'app-categories .ui-add', title: 'tour.categories.3.title', text: 'tour.categories.3.text' },
      // 2026-10-14: a category's side can be changed, with its movements.
      { title: 'tour.categories.4.title', text: 'tour.categories.4.text', since: 3 },
    ],
  },
  products: {
    steps: [
      { sel: 'app-products section.ui-hero.total', title: 'tour.products.1.title', text: 'tour.products.1.text' },
      { sel: 'app-products .ui-bigtitle .ui-round', title: 'tour.products.2.title', text: 'tour.products.2.text' },
      { title: 'tour.products.3.title', text: 'tour.products.3.text' },
    ],
  },
  debts: {
    steps: [
      { sel: 'app-debts section.owed', title: 'tour.debts.1.title', text: 'tour.debts.1.text' },
      { sel: 'app-debts .ui-main .ui-list', title: 'tour.debts.2.title', text: 'tour.debts.2.text' },
      { sel: 'app-debts .ui-bigtitle .ui-pill', title: 'tour.debts.3.title', text: 'tour.debts.3.text' },
      { title: 'tour.debts.4.title', text: 'tour.debts.4.text', since: 2 },
      { sel: 'app-debts .ui-h.with-total', title: 'tour.debts.5.title', text: 'tour.debts.5.text', since: 3 },
      // 2026-10-29: "Salir de tus deudas" (48a).
      { target: 'debts-plan', title: 'tour.debts.6.title', text: 'tour.debts.6.text', since: 4 },
    ],
  },
  debtPlan: {
    steps: [
      { target: 'plan-extra', title: 'tour.debtPlan.1.title', text: 'tour.debtPlan.1.text', since: 2 },
      { target: 'plan-ways', title: 'tour.debtPlan.2.title', text: 'tour.debtPlan.2.text' },
      { target: 'plan-answer', title: 'tour.debtPlan.3.title', text: 'tour.debtPlan.3.text', since: 2 },
      { target: 'plan-order', title: 'tour.debtPlan.4.title', text: 'tour.debtPlan.4.text', since: 3 },
    ],
  },
  card: {
    steps: [
      { sel: 'app-card section.bill', title: 'tour.card.1.title', text: 'tour.card.1.text' },
      { sel: 'app-card .ui-seg.faces', title: 'tour.card.2.title', text: 'tour.card.2.text' },
      { title: 'tour.card.3.title', text: 'tour.card.3.text', since: 2 },
      // 2026-10-19: the card's optional rate, for which debt to pay first (40d).
      { sel: 'app-card .pen', title: 'tour.card.4.title', text: 'tour.card.4.text', since: 3 },
    ],
  },
  loan: {
    steps: [
      { sel: 'app-loan .ui-seg.tabs', title: 'tour.loan.1.title', text: 'tour.loan.1.text' },
      { sel: 'app-loan section.ui-hero', title: 'tour.loan.2.title', text: 'tour.loan.2.text' },
    ],
  },
  plans: {
    steps: [
      { sel: 'app-plans .ui-seg.faces', title: 'tour.plans.1.title', text: 'tour.plans.1.text' },
      { sel: 'app-plans .ui-add', title: 'tour.plans.2.title', text: 'tour.plans.2.text' },
      { sel: 'app-plans .ui-titlebar .bell', title: 'tour.plans.3.title', text: 'tour.plans.3.text' },
    ],
  },
  limit: {
    steps: [
      { sel: 'app-limit section.ui-hero', title: 'tour.limit.1.title', text: 'tour.limit.1.text' },
      { title: 'tour.limit.2.title', text: 'tour.limit.2.text' },
    ],
  },
  goal: {
    steps: [
      { sel: 'app-goal section.ui-hero', title: 'tour.goal.1.title', text: 'tour.goal.1.text' },
      { title: 'tour.goal.2.title', text: 'tour.goal.2.text' },
      // 2026-10-19: this month's suggested contribution, never an instalment (39o).
      { sel: 'app-goal .ui-card.month', title: 'tour.goal.3.title', text: 'tour.goal.3.text', since: 2 },
    ],
  },
  assistant: {
    steps: [
      { title: 'tour.assistant.1.title', text: 'tour.assistant.1.text' },
      { sel: 'app-assistant .compose-bar', title: 'tour.assistant.2.title', text: 'tour.assistant.2.text' },
      { title: 'tour.assistant.3.title', text: 'tour.assistant.3.text', since: 3 },
      { title: 'tour.assistant.4.title', text: 'tour.assistant.4.text', since: 2 },
      { title: 'tour.assistant.5.title', text: 'tour.assistant.5.text', since: 5 },
      { title: 'tour.assistant.6.title', text: 'tour.assistant.6.text', since: 4 },
      // 2026-10-23: the bulb with every question, notes searched, movements that open.
      { target: 'ai-ideas', title: 'tour.assistant.7.title', text: 'tour.assistant.7.text', since: 6 },
      // 2026-10-23: what the person registers most, first in the bulb (42a-42f).
      { target: 'ai-ideas', title: 'tour.assistant.8.title', text: 'tour.assistant.8.text', since: 7 },
      // 2026-10-24: "ábreme los productos de..." answers with a button there.
      { sel: 'app-assistant .compose-bar', title: 'tour.assistant.9.title', text: 'tour.assistant.9.text', since: 8 },
      { sel: 'app-assistant .compose-bar', title: 'tour.assistant.10.title', text: 'tour.assistant.10.text', since: 9 },
      { title: 'tour.assistant.11.title', text: 'tour.assistant.11.text', since: 10 },
      { sel: 'app-assistant .compose-bar', title: 'tour.assistant.12.title', text: 'tour.assistant.12.text', since: 11 },
      { title: 'tour.assistant.13.title', text: 'tour.assistant.13.text', since: 12 },
      { title: 'tour.assistant.14.title', text: 'tour.assistant.14.text', since: 13 },
      // 2026-11-19: the stock market's questions.
      { title: 'tour.assistant.15.title', text: 'tour.assistant.15.text', since: 14 },
    ],
  },
  tax: {
    steps: [
      { title: 'tour.tax.1.title', text: 'tour.tax.1.text' },
      { sel: 'app-tax .year-row', title: 'tour.tax.2.title', text: 'tour.tax.2.text' },
      { sel: 'app-tax section.verdict', title: 'tour.tax.3.title', text: 'tour.tax.3.text' },
      { sel: 'app-tax section.card', title: 'tour.tax.4.title', text: 'tour.tax.4.text' },
      { sel: 'app-tax .ui-titlebar .ui-round', title: 'tour.tax.5.title', text: 'tour.tax.5.text' },
      // 2026-12-08: the salary of each month, in Rentas de trabajo.
      { title: 'tour.tax.6.title', text: 'tour.tax.6.text', since: 5 },
      // 2026-12-14: 2027 and later carry the reform; reworded 2026-12-21 for the
      // conciliated text approved by Congress.
      { title: 'tour.tax.7.title', text: 'tour.tax.7.text', since: 11 },
      { title: 'tour.tax.8.title', text: 'tour.tax.8.text', since: 7 },
      { title: 'tour.tax.9.title', text: 'tour.tax.9.text', since: 8 },
      { title: 'tour.tax.10.title', text: 'tour.tax.10.text', since: 10 },
      // 2026-12-21: what is left to spend each month, under the verdict;
      // 2026-12-22 split into the salary and the other income.
      { sel: 'app-tax button.left', title: 'tour.tax.11.title', text: 'tour.tax.11.text', since: 13 },
      // 2026-12-24: first what a usual month's payslip brings, the months
      // with the prima apart, then the year's average; the same day, what is
      // left free each month (reworded, so `since` moved on).
      { sel: 'app-tax button.left', title: 'tour.tax.12.title', text: 'tour.tax.12.text', since: 15 },
    ],
  },
  review: {
    steps: [
      { title: 'tour.review.1.title', text: 'tour.review.1.text' },
      { sel: 'app-review .origins', title: 'tour.review.2.title', text: 'tour.review.2.text', since: 8 },
      { title: 'tour.review.3.title', text: 'tour.review.3.text', since: 13 },
      // 2026-10-13/14: everything chosen is remembered; "No es un movimiento".
      { title: 'tour.review.4.title', text: 'tour.review.4.text', since: 2 },
      { title: 'tour.review.5.title', text: 'tour.review.5.text', since: 9 },
      // 2026-10-14: a group that repeats answered whole; "Editar" for several chosen.
      // 2026-10-29: one origin at a time (46a-46e); the same shop asked once.
      // 2026-10-31: days, repeated shops and the arrows back inside an origin.
      { title: 'tour.review.6.title', text: 'tour.review.6.text', since: 10 },
      { title: 'tour.review.7.title', text: 'tour.review.7.text', since: 3 },
      { title: 'tour.review.8.title', text: 'tour.review.8.text', since: 4 },
      { title: 'tour.review.9.title', text: 'tour.review.9.text', since: 5 },
      { title: 'tour.review.10.title', text: 'tour.review.10.text', since: 6 },
      // 2026-10-29: the opening balance from a statement that adds up (43a-43e).
      { title: 'tour.review.11.title', text: 'tour.review.11.text', since: 7 },
    ],
  },
  notifications: {
    steps: [
      // 2026-11-11: banks are found by themselves (57a-57g).
      { title: 'tour.notifications.1.title', text: 'tour.notifications.1.text', since: 6 },
      // 2026-10-29: the simple screen (45a-45e) - "Agregar un banco a mano" since 2026-11-11.
      { target: 'notices-add', title: 'tour.notifications.2.title', text: 'tour.notifications.2.text', since: 6 },
      // 2026-10-14: a source's page; "No es mi banco" since 2026-11-11.
      { title: 'tour.notifications.3.title', text: 'tour.notifications.3.text', since: 6 },
      { title: 'tour.notifications.4.title', text: 'tour.notifications.4.text', since: 3 },
      { target: 'notices-status', title: 'tour.notifications.5.title', text: 'tour.notifications.5.text', since: 4 },
    ],
  },
  export: {
    steps: [
      { sel: 'app-export section.option', title: 'tour.export.1.title', text: 'tour.export.1.text' },
      { title: 'tour.export.2.title', text: 'tour.export.2.text' },
    ],
  },
  google: {
    steps: [
      { sel: 'app-account section.who', title: 'tour.google.1.title', text: 'tour.google.1.text' },
      { sel: 'app-account section.copy', title: 'tour.google.2.title', text: 'tour.google.2.text' },
    ],
  },
  erase: {
    steps: [
      { title: 'tour.erase.1.title', text: 'tour.erase.1.text' },
    ],
  },
  entry: {
    steps: [
      { sel: 'app-entry .ui-seg.kinds', title: 'tour.entry.1.title', text: 'tour.entry.1.text' },
      { sel: 'app-entry app-amount-field', title: 'tour.entry.2.title', text: 'tour.entry.2.text' },
      { sel: 'app-entry .ui-list.ends', title: 'tour.entry.3.title', text: 'tour.entry.3.text' },
      { sel: 'app-entry app-form-foot .again', title: 'tour.entry.4.title', text: 'tour.entry.4.text' },
      { title: 'tour.entry.5.title', text: 'tour.entry.5.text', since: 2 },
      { title: 'tour.entry.6.title', text: 'tour.entry.6.text', since: 6 },
      { title: 'tour.entry.7.title', text: 'tour.entry.7.text', since: 5 },
      { sel: 'app-entry .ui-list.ends', title: 'tour.entry.8.title', text: 'tour.entry.8.text', since: 6 },
      { title: 'tour.entry.9.title', text: 'tour.entry.9.text', since: 8 },
    ],
  },
} satisfies Record<string, Tour>;

export type TourId = keyof typeof TOUR_LIST;
export const TOURS: Record<TourId, Tour> = TOUR_LIST;

/** Which screen's tour a route offers; the first match wins, most specific first. */
const ROUTE_TOURS: [RegExp, TourId][] = [
  [/^\/more/, 'more'], [/^\/pro/, 'pro'], [/^\/view\/bar/, 'bar'], [/^\/view/, 'view'], [/^\/accounts/, 'accounts'], [/^\/currencies/, 'currencies'], [/^\/report/, 'report'],
  [/^\/categories/, 'categories'], [/^\/products/, 'products'], [/^\/debts\/loan\//, 'loan'], [/^\/debts\/plan/, 'debtPlan'], [/^\/debts\/\d/, 'card'],
  [/^\/debts/, 'debts'], [/^\/reminders/, 'reminders'], [/^\/stocks/, 'stocks'], [/^\/plans\/goal\//, 'goal'], [/^\/plans\/\d/, 'limit'], [/^\/plans/, 'plans'],
  [/^\/tax/, 'tax'], [/^\/review/, 'review'], [/^\/notifications/, 'notifications'], [/^\/export/, 'export'],
  [/^\/account(\?|$)/, 'google'], [/^\/erase/, 'erase'], [/^\/assistant/, 'assistant'],
];

const ON_KEY = 'finance.tours.on';
const SEEN_KEY = 'finance.tours.seen';

export interface ActiveTour {
  id: TourId;
  /** -1 is the welcome card, before the first step. */
  step: number;
  /** The steps on show: all of them, or only what is new since last seen. */
  steps: TourStep[];
  /** Only what changed since the person last saw this tour. */
  news: boolean;
}

@Injectable({ providedIn: 'root' })
export class TourService {
  readonly enabled = signal(read(ON_KEY) !== '0');
  readonly active = signal<ActiveTour | null>(null);
  /** The version of each tour this device has seen. */
  private seen = parseSeenVersions<TourId>(read(SEEN_KEY), TOUR_LIST);
  /** Asked while another tour was on screen: started when that one ends. */
  private waiting: { id: TourId; path: string }[] = [];
  private readonly router = inject(Router);

  /** The screen the last navigation landed on, without its query. */
  private lastPath = '';
  /** The screen the last navigation to a new screen asked for with a query. */
  private askedWithQuery: string | null = null;

  constructor() {
    // A screen's own tour the first time it is reached: offered a moment
    // after it opens, so what it lights has been drawn, and only if the
    // person is still there (Jose, 2026-10-29). Never when the screen was
    // reached to do something in it (a query: a new account, one account's
    // products, a statement...), never for a change of query on the same
    // screen, and never while a form or a sheet is open or the screen has
    // too little on it to explain - then it waits for another visit.
    this.router.events.subscribe(event => {
      // Asked with a query, the screen may drop it before landing (Cuentas
      // takes "?new=account" off at once): what was ASKED decides.
      if (event instanceof NavigationStart) {
        const asked = event.url.split('?')[0];
        if (asked !== this.lastPath && asked !== this.askedWithQuery) this.askedWithQuery = event.url.includes('?') ? asked : null;
        return;
      }
      if (!(event instanceof NavigationEnd)) return;
      const url = event.urlAfterRedirects;
      const path = url.split('?')[0];
      const sameScreen = path === this.lastPath;
      this.lastPath = path;
      const asked = this.askedWithQuery === path;
      if (!asked) this.askedWithQuery = null;
      if (sameScreen || url.includes('?') || asked) return;
      const found = ROUTE_TOURS.find(([pattern]) => pattern.test(url));
      if (found) this.offerWhenReady(found[1], url, 0);
    });
  }

  /** The route's tour once the screen is drawn and free; tried three times. */
  private offerWhenReady(id: TourId, url: string, tries: number): void {
    setTimeout(() => {
      if (this.router.url !== url || !this.enabled()) return;
      const shown = stepsToShow(TOURS[id], this.seen.get(id) ?? 0);
      if (!shown) return;
      if (!screenReadyFor(shown.steps)) {
        if (tries < 2) this.offerWhenReady(id, url, tries + 1);
        return;
      }
      this.offer(id);
    }, tries === 0 ? 1100 : 1500);
  }

  /** Starts a tour the first time it is asked for, if tours are on. */
  offer(id: TourId): void {
    if (!this.enabled() || !stepsToShow(TOURS[id], this.seen.get(id) ?? 0)) return;
    const path = this.router.url.split('?')[0];
    if (this.active()) {
      if (this.active()!.id !== id && !this.waiting.some(w => w.id === id)) this.waiting.push({ id, path });
      return;
    }
    // Inicio's own tour comes before any other, so the person meets the app first.
    if (id !== 'home' && !this.seen.has('home')) {
      if (!this.waiting.some(w => w.id === id)) this.waiting.push({ id, path });
      return;
    }
    this.start(id);
  }

  /** Starts a tour whether it was seen or not (Más → Guías). */
  replay(id: TourId): void {
    this.waiting = [];
    this.start(id, true);
  }

  next(): void {
    const now = this.active();
    if (!now) return;
    if (now.step + 1 < now.steps.length) this.active.set({ ...now, step: now.step + 1 });
    else this.end();
  }

  /** "Omitir", "Ahora no" or "Listo": the tour is seen either way. */
  end(): void {
    const now = this.active();
    if (!now) return;
    this.seen.set(now.id, versionOf(TOURS[now.id]));
    write(SEEN_KEY, [...this.seen].map(([id, v]) => `${id}@${v}`).join(','));
    this.active.set(null);
    // A tour that waited starts only on the screen it was asked on, and only
    // if that screen still has what it explains; otherwise it waits for
    // another visit, unseen.
    const following = this.waiting.shift();
    if (!following || !this.enabled()) return;
    setTimeout(() => {
      const shown = stepsToShow(TOURS[following.id], this.seen.get(following.id) ?? 0);
      if (!shown || this.active() || this.router.url.split('?')[0] !== following.path) return;
      if (!screenReadyFor(shown.steps, following.id === 'entry')) return;
      this.start(following.id);
    }, 400);
  }

  setEnabled(on: boolean): void {
    this.enabled.set(on);
    write(ON_KEY, on ? '1' : '0');
    if (!on) { this.waiting = []; this.active.set(null); }
  }

  /** Every tour shows again the next time its part is reached. */
  resetAll(): void {
    this.seen.clear();
    write(SEEN_KEY, '');
  }

  private start(id: TourId, whole = false): void {
    const shown = whole ? { steps: TOURS[id].steps, news: false } : stepsToShow(TOURS[id], this.seen.get(id) ?? 0);
    if (!shown) return;
    // What is new comes without the welcome card: it was already said.
    this.active.set({ id, step: TOURS[id].welcome && !shown.news ? -1 : 0, ...shown });
  }
}

/**
 * Whether the screen on show has what these steps explain: no form or sheet
 * open over it (unless the tour is a form's own), no empty screen, and at
 * least half of the things the steps light drawn.
 */
function screenReadyFor(steps: readonly TourStep[], inForm = false): boolean {
  if (!inForm && Array.from(document.querySelectorAll('ion-modal')).some(m => !m.classList.contains('overlay-hidden'))) return false;
  if (shown('ion-router-outlet > .ion-page:not(.ion-page-hidden) app-empty .ui-empty:not(.compact)')) return false;
  const lit = steps.filter(s => s.sel || s.target);
  if (lit.length === 0) return true;
  const drawn = lit.filter(s => shown(s.sel ?? `[data-tour="${s.target}"]`)).length;
  return drawn * 2 >= lit.length;
}

function shown(selector: string): boolean {
  for (const element of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
    if (element.closest('.ion-page-hidden')) continue;
    const r = element.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return true;
  }
  return false;
}

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* storage may refuse */ }
}
