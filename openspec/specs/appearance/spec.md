# appearance Specification

## Purpose

Lets the user choose whether the app uses a light or dark colour theme, or follows the operating system, and keeps that choice across restarts.

## Requirements

### Requirement: Theme defaults to following the OS
The app SHALL offer three theme choices: Light, Dark and System. When the user has never picked a theme, or the saved value is missing or unrecognised, the choice SHALL be System. Under System the app's colours SHALL follow the operating system's light or dark colour scheme, including when the OS scheme changes while the app is open.

#### Scenario: Fresh install follows the OS
- **GIVEN** a fresh install with no saved theme choice
- **WHEN** the app opens
- **THEN** the theme choice is System and the app uses dark colours if the OS prefers dark, light colours otherwise

#### Scenario: OS scheme changes while on System
- **GIVEN** the theme choice is System
- **WHEN** the OS colour scheme changes from light to dark
- **THEN** the app switches to dark colours without a restart

#### Scenario: Unrecognised saved value
- **GIVEN** the saved theme value is not one of light, dark or system
- **WHEN** the app opens
- **THEN** the theme choice is treated as System

### Requirement: Explicit choice overrides the OS
When the user picks Light or Dark, the app SHALL use that colour theme whatever the OS colour scheme is. The change SHALL take effect immediately, without a reload or restart.

#### Scenario: Light while the OS is dark
- **GIVEN** the OS prefers dark and the app is showing dark colours
- **WHEN** the user picks Light
- **THEN** the app switches to light colours immediately

#### Scenario: Dark while the OS is light
- **GIVEN** the OS prefers light
- **WHEN** the user picks Dark
- **THEN** the app switches to dark colours immediately

#### Scenario: Back to System
- **GIVEN** the user had picked Light while the OS prefers dark
- **WHEN** the user picks System
- **THEN** the app switches back to dark colours to match the OS

### Requirement: Theme choice persists across restarts
The app SHALL remember the user's theme choice on this machine and use it the next time it opens. A remembered Light or Dark choice SHALL be in effect before the app's first paint, so the window never briefly shows the other theme's colours.

#### Scenario: Dark is remembered with no light flash
- **GIVEN** the user picked Dark
- **WHEN** the app restarts while the OS prefers light
- **THEN** the app opens in dark colours and no light-coloured page is painted first

#### Scenario: System is remembered
- **GIVEN** the user picked Light and then System
- **WHEN** the app restarts
- **THEN** the theme choice is System and follows the OS

### Requirement: Theme control at the sidebar bottom
The main app sidebar SHALL show a theme control at its bottom, below the navigation items. The control SHALL show which of Light, Dark and System is currently chosen. It SHALL be usable with the keyboard alone: it can be reached with Tab, the choice can be changed with the arrow keys, and focus is visible.

#### Scenario: Control shows the current choice
- **GIVEN** the saved theme choice is Dark
- **WHEN** the main app is shown
- **THEN** the sidebar's theme control shows Dark as selected and exposes it as the checked option to assistive technology

#### Scenario: Keyboard-only change
- **GIVEN** keyboard focus is on the theme control with System selected
- **WHEN** the user presses an arrow key
- **THEN** the selection moves to the neighbouring choice, that theme is applied immediately, and the focused option has a visible focus outline

#### Scenario: Control stays at the bottom of the window
- **GIVEN** a screen whose content is taller than the window
- **WHEN** the user views it
- **THEN** the theme control stays visible at the bottom of the sidebar without scrolling the page
