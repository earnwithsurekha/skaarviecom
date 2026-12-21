# Skaarvi login URLs

These entry points reflect the current application routes. For production, use
your deployed HTTPS domain followed by the path shown below. The local frontend
uses `http://127.0.0.1:3000`.

| Account type | Path | Local login URL | Sign-in method | Default destination |
| --- | --- | --- | --- | --- |
| Customer support | `/customersupport` | [Customer support login](http://127.0.0.1:3000/customersupport) | Work email and password | `/customersupport/chat` |
| Staff | `/login/staff` | [Staff login](http://127.0.0.1:3000/login/staff) | Email, password and email verification code | `/admin/workspace` |
| Admin | `/login/admin` | [Admin login](http://127.0.0.1:3000/login/admin) | Email, password and email verification code | `/admin/dashboard` |
| Manufacturer / seller | `/login/manufacturer` | [Manufacturer login](http://127.0.0.1:3000/login/manufacturer) | Email and password | `/manufacturer/products` |
| Reseller | `/` (Login menu) | [Homepage: choose Login > Reseller](http://127.0.0.1:3000/) | Email/mobile and password, or email OTP | `/reseller/dashboard` |
| Customer | `/login/customer` | [Customer login](http://127.0.0.1:3000/login/customer) | Email/mobile and password | `/customer` |

## Important notes

- **Reseller:** open the homepage, click **Login**, then select **Reseller**.
  There is currently no standalone `/login/reseller` page.
- `/staff` is not the staff login URL; use `/login/staff`.
- `/login` redirects to the homepage, rather than displaying a login form.
- Admin and staff sign-in require configured email delivery for the verification
  code. Opening a login page does not grant its role or permissions.
- The customer login page honors a supplied `redirect` query parameter after
  successful sign-in; `/customer` is its default destination.
- These routes must be present in the deployed application. Updating production
  database accounts alone does not deploy application routes.
- Passwords, OTPs and database credentials must not be recorded in this document.

## Source of truth

- [Admin and staff sign-in](../components/AdminSignIn.js)
- [Customer support sign-in](../app/customersupport/page.js)
- [Manufacturer sign-in](../app/login/manufacturer/page.js)
- [Customer sign-in](../app/login/customer/page.js)
- [Homepage reseller sign-in menu](../components/PublicHeader.js)
- [Generic login redirect](../app/login/page.js)
