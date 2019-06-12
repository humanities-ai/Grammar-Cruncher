import React from "react";
import PageTemplate from "../../components/PageTemplate";
import SectionForm from "../../forms/sections";

const AddSection = () => {
  return (
    <PageTemplate preventAlertClose={true} title="Add Section">
      <SectionForm type="add" />
    </PageTemplate>
  );
};

export default AddSection;