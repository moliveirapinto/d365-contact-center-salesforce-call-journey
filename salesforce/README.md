# Salesforce package

| File | Use it for |
|---|---|
| **`D365ContactCenter_CallJourney_Salesforce.zip`** | **Installing.** Upload this zip with Workbench or the Salesforce CLI. See [Step 1](../docs/1-install-salesforce.md). |
| `source/` | The same components, unzipped (Metadata API format): to read, review or modify. `package.xml` lists everything that gets installed. |

The manifest lists 14 top-level components (API version 62.0); the Salesforce deployment count also includes nested object metadata. Redeploy this zip when upgrading to 1.4.0.
