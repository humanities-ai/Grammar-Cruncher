### **Description:**
The page template component is used as a wrapper for every page in the admin panel, except for the error pages. This component initializes the document title, the page title, and the primary button. It also manages the alert component and sets focus to the top of the document on initial render. This component receives props from is parent.

<br/>

### **Actions:**
| Action | Arguments | File Location | Description |
| --- | --- | --- | --- |
| closeAlert | none | src/actions/components/alertActions | closes and resets the alert message
| pageBtn | {to, text} | src/actions/components/headerActions | takes an object as a single argument. to is a typeOf string and is the url path. text is a typeOf string and is the url text
| updateTitle | string | src/actions/components/headerActions | title of page

<br/>

### **Props:**
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| children | node | yes | child nodes of the component |
| pageDesc | string | no | page description |
| preventAlertClose | bool | no | default value is false. If value is true, alert will not close or reset when component dismounts |
| primaryBTN | {path, text} | no | object with two keys, path and text. path defines the url path of the primary button. Text defines the url text of the primary button |
| title | string | yes | title of the page |

___
<br/>
<br/>